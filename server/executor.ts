import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export type EnvironmentKind = "local" | "wsl" | "ssh";

export interface Environment {
  /** "local" | "wsl:<发行版>" | "ssh:<id>" */
  id: string;
  kind: EnvironmentKind;
  label: string;
}

export interface SshEnvironment extends Environment {
  kind: "ssh";
  user: string;
  host: string;
  port: number | null;
}

export class EnvironmentError extends Error {
  constructor(
    message: string,
    readonly statusCode: number,
  ) {
    super(message);
    this.name = "EnvironmentError";
  }
}

const DEFAULT_TIMEOUT_MS = 30_000;
const MAX_BUFFER_BYTES = 16 * 1024 * 1024;

/** 远程命令要经由远端 shell 拼接，每个参数单独加引号，避免空格和元字符被解释。 */
function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

function readStderr(error: unknown): string {
  if (error && typeof error === "object" && "stderr" in error) {
    const value = (error as { stderr?: unknown }).stderr;
    if (typeof value === "string" && value.trim()) {
      return value;
    }
  }
  return error instanceof Error ? error.message : String(error);
}

function readCode(error: unknown): string | undefined {
  if (error && typeof error === "object" && "code" in error) {
    const value = (error as { code?: unknown }).code;
    if (typeof value === "string") {
      return value;
    }
  }
  return undefined;
}

function mapEnvironmentError(
  error: unknown,
  env: Environment,
  command: string,
): EnvironmentError {
  const code = readCode(error);
  const stderr = readStderr(error);
  const lower = stderr.toLowerCase();

  if (code === "ENOENT") {
    if (env.kind === "wsl") {
      return new EnvironmentError("未找到 wsl 命令，请先启用 WSL", 500);
    }
    if (env.kind === "ssh") {
      return new EnvironmentError("未找到 ssh 命令，请先安装 OpenSSH 客户端", 500);
    }
    return new EnvironmentError(`未找到 ${command} 命令`, 500);
  }

  if (lower.includes("command not found") || lower.includes("execvpe") || lower.includes("failed to exec")) {
    return new EnvironmentError(`目标环境里未找到 ${command} 命令`, 500);
  }

  if (code === "ETIMEDOUT" || (error as { killed?: boolean }).killed) {
    return new EnvironmentError("命令执行超时，请检查网络或目标机器状态", 504);
  }

  if (env.kind === "ssh") {
    if (lower.includes("permission denied")) {
      return new EnvironmentError(
        "SSH 认证失败。本工具只支持免密登录，请先配置密钥（例如 ssh-copy-id）",
        401,
      );
    }
    if (lower.includes("could not resolve hostname")) {
      return new EnvironmentError("无法解析主机名，请检查主机地址", 400);
    }
    if (lower.includes("connection refused") || lower.includes("connection timed out")) {
      return new EnvironmentError("无法连接到目标主机，请检查地址与端口", 502);
    }
    if (lower.includes("host key verification failed")) {
      return new EnvironmentError("目标主机密钥校验失败，请先手动 ssh 一次确认指纹", 400);
    }
  }

  if (env.kind === "wsl") {
    if (lower.includes("no distribution") || lower.includes("no installed distributions")) {
      return new EnvironmentError("未找到该 WSL 发行版", 400);
    }
  }

  if (lower.includes("no such file or directory") || lower.includes("cannot change to")) {
    return new EnvironmentError("目录不存在，请检查路径", 400);
  }
  if (lower.includes("not a git repository")) {
    return new EnvironmentError("该路径不是 Git 仓库", 400);
  }
  if (lower.includes("permission denied")) {
    return new EnvironmentError("没有访问该路径的权限", 403);
  }

  return new EnvironmentError(stderr.trim() || "执行命令失败", 502);
}

export interface RunOptions {
  timeoutMs?: number;
  /** 仅本机环境生效：传给子进程的环境变量（远程环境使用目标机器自己的环境）。 */
  env?: NodeJS.ProcessEnv;
}

export interface RunResult {
  stdout: string;
  stderr: string;
}

/**
 * 在指定环境里执行命令，错误原样抛出。
 * 调用方统一用参数表达工作目录（例如 `git -C <path>`），这样三种环境的行为一致。
 * 需要统一的中文错误文案时用 runInEnvironment；需要自己解释 stderr 的调用方（例如 gh）
 * 直接用它，再套自己的错误映射。
 */
export async function execInEnvironment(
  env: Environment,
  command: string,
  args: string[],
  options: RunOptions = {},
): Promise<RunResult> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  if (env.kind === "local") {
    const result = await execFileAsync(command, args, {
      timeout: timeoutMs,
      maxBuffer: MAX_BUFFER_BYTES,
      windowsHide: true,
      encoding: "utf8",
      ...(options.env ? { env: options.env } : {}),
    });
    return { stdout: result.stdout, stderr: result.stderr };
  }

  if (env.kind === "wsl") {
    const distro = env.id.slice("wsl:".length);
    if (!distro) {
      throw new EnvironmentError("WSL 环境缺少发行版名称", 500);
    }
    const result = await execFileAsync(
      "wsl.exe",
      ["-d", distro, "-e", command, ...args],
      {
        timeout: timeoutMs,
        maxBuffer: MAX_BUFFER_BYTES,
        windowsHide: true,
        encoding: "utf8",
      },
    );
    return { stdout: result.stdout, stderr: result.stderr };
  }

  const sshEnv = env as SshEnvironment;
  if (!sshEnv.user || !sshEnv.host) {
    throw new EnvironmentError("SSH 环境缺少用户名或主机", 500);
  }
  const remoteCommand = [command, ...args].map(shellQuote).join(" ");
  const sshArgs = [
    "-o",
    "BatchMode=yes",
    "-o",
    "ConnectTimeout=5",
    "-o",
    "StrictHostKeyChecking=accept-new",
    ...(sshEnv.port ? ["-p", String(sshEnv.port)] : []),
    `${sshEnv.user}@${sshEnv.host}`,
    remoteCommand,
  ];
  const result = await execFileAsync("ssh", sshArgs, {
    timeout: timeoutMs,
    maxBuffer: MAX_BUFFER_BYTES,
    windowsHide: true,
    encoding: "utf8",
  });
  return { stdout: result.stdout, stderr: result.stderr };
}

export async function runInEnvironment(
  env: Environment,
  command: string,
  args: string[],
  options: RunOptions = {},
): Promise<RunResult> {
  try {
    return await execInEnvironment(env, command, args, options);
  } catch (error) {
    if (error instanceof EnvironmentError) {
      throw error;
    }
    throw mapEnvironmentError(error, env, command);
  }
}

/** 连通性检查：确认目标环境能执行命令。 */
export async function testEnvironment(env: Environment): Promise<void> {
  if (env.kind === "local") {
    return;
  }
  await runInEnvironment(env, "git", ["--version"], { timeoutMs: 15_000 });
}
