import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export class GitHubError extends Error {
  constructor(
    message: string,
    readonly statusCode: number,
  ) {
    super(message);
    this.name = "GitHubError";
  }
}

export function mapGhError(stderr: string, code?: string): GitHubError {
  if (code === "ENOENT") {
    return new GitHubError("gh 命令不可用，请先安装 GitHub CLI 并执行 gh auth login", 500);
  }
  if (code === "ETIMEDOUT" || code === "ABORT_ERR") {
    return new GitHubError("GitHub 请求超时，请稍后重试", 504);
  }

  const lower = stderr.toLowerCase();
  if (lower.includes("rate limit")) {
    return new GitHubError("GitHub API 配额已用尽，请稍后重试", 429);
  }
  if (
    lower.includes("bad credentials") ||
    lower.includes("requires authentication") ||
    lower.includes("http 401") ||
    lower.includes("gh auth login")
  ) {
    return new GitHubError("gh 未登录或凭证无效，请执行 gh auth login", 401);
  }
  if (lower.includes("admin rights") || lower.includes("must have admin")) {
    return new GitHubError("没有权限修改该仓库的 issue，请确认 gh 账号对该仓库有写入权限", 403);
  }
  if (lower.includes("validation failed") || lower.includes("http 422")) {
    return new GitHubError("GitHub 拒绝了这次修改（可能是目标标签不存在），请检查仓库标签", 422);
  }
  if (lower.includes("required scopes") || lower.includes("insufficient_scopes")) {
    return new GitHubError("token 权限不足，请检查 gh 的 scopes", 403);
  }
  if (
    lower.includes("could not resolve to a repository") ||
    lower.includes("not found") ||
    lower.includes("http 404")
  ) {
    return new GitHubError("仓库不存在或无权访问", 404);
  }

  const trimmed = stderr.trim();
  return new GitHubError(
    trimmed ? `调用 GitHub 失败：${trimmed}` : "调用 GitHub 失败，请稍后重试",
    502,
  );
}

function buildEnv(): NodeJS.ProcessEnv {
  if (process.env.GITHUB_TOKEN) {
    return { ...process.env, GH_TOKEN: process.env.GITHUB_TOKEN };
  }
  return process.env;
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

async function run(args: string[]): Promise<string> {
  try {
    const { stdout } = await execFileAsync("gh", args, {
      env: buildEnv(),
      timeout: 20_000,
      maxBuffer: 8 * 1024 * 1024,
      windowsHide: true,
      encoding: "utf8",
    });
    return stdout;
  } catch (error) {
    const code = readCode(error);
    const killed = Boolean((error as { killed?: boolean }).killed);
    const signal = (error as { signal?: string }).signal;
    if (killed || signal === "SIGTERM") {
      throw new GitHubError("GitHub 请求超时，请稍后重试", 504);
    }
    throw mapGhError(readStderr(error), code);
  }
}

export async function runGhApi<T>(args: string[]): Promise<T> {
  const stdout = await run(["api", ...args]);
  try {
    return JSON.parse(stdout) as T;
  } catch {
    throw new GitHubError("GitHub 返回了无法解析的响应", 502);
  }
}

export async function runGhText(args: string[]): Promise<string> {
  return run(["api", ...args]);
}
