import { execInEnvironment, type Environment } from "./executor";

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
  if (lower.includes("permission denied (publickey)") || lower.includes("permission denied (password")) {
    return new GitHubError("SSH 认证失败：只支持免密登录，请先配置密钥", 401);
  }
  if (
    lower.includes("connection refused") ||
    lower.includes("could not resolve hostname") ||
    lower.includes("connection timed out")
  ) {
    return new GitHubError("无法连接到目标主机，请检查地址与端口", 502);
  }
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
  if (lower.includes("read:project") || lower.includes("'project'")) {
    return new GitHubError("需要 read:project 权限，请先执行 gh auth refresh -s project", 403);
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

/** GITHUB_TOKEN 只在把命令跑在本机时注入；远程环境用目标机器自己的 gh 登录态。 */
function buildLocalEnv(): NodeJS.ProcessEnv {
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

async function run(env: Environment, args: string[]): Promise<string> {
  try {
    const { stdout } = await execInEnvironment(env, "gh", args, {
      timeoutMs: 30_000,
      ...(env.kind === "local" ? { env: buildLocalEnv() } : {}),
    });
    return stdout;
  } catch (error) {
    const code = readCode(error);
    const killed = Boolean((error as { killed?: boolean }).killed);
    const signal = (error as { signal?: string }).signal;
    if (killed || signal === "SIGTERM" || code === "ETIMEDOUT") {
      throw new GitHubError("GitHub 请求超时，请稍后重试", 504);
    }
    const stderr = readStderr(error);
    if (code === "ENOENT" || /execvpe\(gh\)|gh:\s*(command\s+)?not found/i.test(stderr)) {
      if (env.kind === "local") {
        throw new GitHubError("gh 命令不可用，请先安装 GitHub CLI 并执行 gh auth login", 500);
      }
      throw new GitHubError(`目标环境（${env.label}）里未找到 gh 命令，请先安装 GitHub CLI`, 500);
    }
    throw mapGhError(stderr, code);
  }
}

export async function runGhApi<T>(env: Environment, args: string[]): Promise<T> {
  const stdout = await run(env, ["api", ...args]);
  try {
    return JSON.parse(stdout) as T;
  } catch {
    throw new GitHubError("GitHub 返回了无法解析的响应", 502);
  }
}

export async function runGhText(env: Environment, args: string[]): Promise<string> {
  return run(env, ["api", ...args]);
}

interface GraphqlResponse<T> {
  data?: T;
  errors?: Array<{ message: string; type?: string }>;
}

/**
 * 调 `gh api graphql`。变量一律按字符串传，GraphQL 的 ID 与 String 类型都能接受。
 * GraphQL 的失败放在 200 响应的 errors 里，需要手动转成 GitHubError。
 */
export async function runGhGraphql<T>(
  env: Environment,
  query: string,
  variables: Record<string, string | number> = {},
): Promise<T> {
  const args = ["api", "graphql", "-f", `query=${query}`];
  for (const [key, value] of Object.entries(variables)) {
    args.push("-f", `${key}=${String(value)}`);
  }

  const stdout = await run(env, args);
  let parsed: GraphqlResponse<T>;
  try {
    parsed = JSON.parse(stdout) as GraphqlResponse<T>;
  } catch {
    throw new GitHubError("GitHub 返回了无法解析的响应", 502);
  }

  if (parsed.errors?.length) {
    const message = parsed.errors.map((error) => error.message).join("；");
    throw mapGhError(message);
  }
  if (!parsed.data) {
    throw new GitHubError("GitHub 返回了空数据", 502);
  }
  return parsed.data;
}
