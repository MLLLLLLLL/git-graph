// 移植自 zai-org/ZCode packages/services/src/git/repo/gitCliRepo.ts 的 getCommitGraph
// 与解析函数（Apache-2.0），去掉了依赖注入与 workspace 解析层。
import type {
  GitCommitGraphCommit,
  GitCommitGraphRef,
  GitCommitGraphResult,
} from "../src/types";
import { EnvironmentError, runInEnvironment, type Environment } from "./executor";
import { parseGitHubRemote } from "./githubRepo";

const DEFAULT_MAX_COUNT = 100;
const MAX_MAX_COUNT = 200;
const RECORD_SEPARATOR = "\x1e";
const FIELD_SEPARATOR = "\x00";

export class GitGraphError extends Error {
  constructor(
    message: string,
    readonly statusCode: number,
  ) {
    super(message);
    this.name = "GitGraphError";
  }
}

function runGit(env: Environment, repoPath: string, args: string[]) {
  // 统一用 -C 指定仓库，这样本机、WSL、SSH 三种环境的行为一致。
  return runInEnvironment(env, "git", ["-C", repoPath, ...args]);
}

function normalizeMaxCount(maxCount: number | undefined): number {
  if (typeof maxCount !== "number" || !Number.isFinite(maxCount)) {
    return DEFAULT_MAX_COUNT;
  }

  return Math.min(MAX_MAX_COUNT, Math.max(1, Math.floor(maxCount)));
}

function normalizeSkip(skip: number | undefined): number {
  if (typeof skip !== "number" || !Number.isFinite(skip)) {
    return 0;
  }

  return Math.max(0, Math.floor(skip));
}

function addRef(refs: GitCommitGraphRef[], ref: GitCommitGraphRef): void {
  if (refs.some((candidate) => candidate.kind === ref.kind && candidate.name === ref.name)) {
    return;
  }

  refs.push(ref);
}

function parseDecorationRef(rawRef: string): GitCommitGraphRef | null {
  const ref = rawRef.trim();
  if (!ref) {
    return null;
  }

  if (ref === "HEAD") {
    return { name: "HEAD", kind: "head" };
  }

  const tagPrefix = "tag: ";
  if (ref.startsWith(tagPrefix)) {
    const tagRef = ref.slice(tagPrefix.length).trim();
    const name = tagRef.startsWith("refs/tags/") ? tagRef.slice("refs/tags/".length) : tagRef;
    return name ? { name, kind: "tag" } : null;
  }

  if (ref.startsWith("refs/heads/")) {
    const name = ref.slice("refs/heads/".length);
    return name ? { name, kind: "branch" } : null;
  }

  if (ref.startsWith("refs/remotes/")) {
    const name = ref.slice("refs/remotes/".length);
    return name ? { name, kind: "remote" } : null;
  }

  if (ref.startsWith("refs/tags/")) {
    const name = ref.slice("refs/tags/".length);
    return name ? { name, kind: "tag" } : null;
  }

  return { name: ref, kind: ref.includes("/") ? "remote" : "branch" };
}

function parseRefs(rawDecorations: string): GitCommitGraphRef[] {
  const refs: GitCommitGraphRef[] = [];
  for (const rawDecoration of rawDecorations.split(", ")) {
    const decoration = rawDecoration.trim();
    if (!decoration) {
      continue;
    }

    const headPointer = "HEAD -> ";
    if (decoration.startsWith(headPointer)) {
      addRef(refs, { name: "HEAD", kind: "head" });
      const pointedRef = parseDecorationRef(decoration.slice(headPointer.length));
      if (pointedRef) {
        addRef(refs, pointedRef);
      }
      continue;
    }

    const parsedRef = parseDecorationRef(decoration);
    if (parsedRef) {
      addRef(refs, parsedRef);
    }
  }

  return refs;
}

function parseRecords(stdout: string): GitCommitGraphCommit[] {
  return stdout
    .split(RECORD_SEPARATOR)
    .map((record) => record.trim())
    .filter((record) => record.length > 0)
    .map((record): GitCommitGraphCommit | null => {
      const [hash, parents, authorName, authoredAtSeconds, subject, decorations] =
        record.split(FIELD_SEPARATOR);
      if (!hash) {
        return null;
      }

      const timestampSeconds = authoredAtSeconds
        ? Number.parseInt(authoredAtSeconds, 10)
        : Number.NaN;
      return {
        hash,
        parents: parents ? parents.split(" ").filter(Boolean) : [],
        refs: parseRefs(decorations ?? ""),
        subject: subject ?? "",
        authorName: authorName || null,
        authoredAtMs: Number.isNaN(timestampSeconds) ? null : timestampSeconds * 1000,
      };
    })
    .filter((commit): commit is GitCommitGraphCommit => Boolean(commit));
}

function readErrorMessage(error: unknown): string {
  if (error && typeof error === "object" && "stderr" in error) {
    const stderr = String((error as { stderr?: unknown }).stderr ?? "").trim();
    if (stderr) {
      return stderr;
    }
  }

  return error instanceof Error ? error.message : String(error);
}

function isEmptyRepositoryMessage(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes("does not have any commits yet") ||
    lower.includes("your current branch") ||
    lower.includes("bad default revision") ||
    lower.includes("ambiguous argument 'head'")
  );
}

export async function getCommitGraph(
  repoPath: string,
  env: Environment,
  maxCount?: number,
  skip?: number,
): Promise<GitCommitGraphResult> {
  let repoRoot: string;
  try {
    const { stdout } = await runGit(env, repoPath, ["rev-parse", "--show-toplevel"]);
    repoRoot = stdout.trim();
  } catch (error) {
    // 环境层已经给出精确原因（连不上 / 认证失败 / 不是仓库），原样抛出。
    if (error instanceof EnvironmentError) {
      throw error;
    }
    throw new GitGraphError(`不是 Git 仓库：${repoPath}`, 400);
  }

  if (!repoRoot) {
    throw new GitGraphError(`无法定位仓库根目录：${repoPath}`, 400);
  }

  const normalizedMaxCount = normalizeMaxCount(maxCount);
  const normalizedSkip = normalizeSkip(skip);

  let stdout: string;
  try {
    const result = await runGit(env, repoRoot, [
      "log",
      "HEAD",
      "--branches",
      "--tags",
      "--remotes",
      "--date-order",
      "--topo-order",
      `--skip=${normalizedSkip}`,
      `--max-count=${normalizedMaxCount + 1}`,
      "--format=%H%x00%P%x00%an%x00%at%x00%s%x00%D%x1e",
    ]);
    stdout = result.stdout;
  } catch (error) {
    const message =
      error instanceof EnvironmentError ? error.message : readErrorMessage(error);
    if (isEmptyRepositoryMessage(message)) {
      return { commits: [], hasMore: false, repoRoot };
    }

    if (error instanceof EnvironmentError) {
      throw error;
    }
    throw new GitGraphError(`读取 Git 历史失败：${message}`, 500);
  }

  const parsedCommits = parseRecords(stdout);
  return {
    commits: parsedCommits.slice(0, normalizedMaxCount),
    hasMore: parsedCommits.length > normalizedMaxCount,
    repoRoot,
  };
}

export interface RepoInfo {
  repoRoot: string;
  githubOwner: string | null;
  githubRepo: string | null;
}

/** 在指定环境里定位仓库，并尝试从 origin 推断对应的 GitHub 仓库。 */
export async function getRepoInfo(repoPath: string, env: Environment): Promise<RepoInfo> {
  const { stdout } = await runGit(env, repoPath, ["rev-parse", "--show-toplevel"]);
  const repoRoot = stdout.trim();
  if (!repoRoot) {
    throw new GitGraphError(`无法定位仓库根目录：${repoPath}`, 400);
  }

  let githubOwner: string | null = null;
  let githubRepo: string | null = null;

  try {
    const origin = await runGit(env, repoRoot, ["remote", "get-url", "origin"]);
    const parsed = parseGitHubRemote(origin.stdout.trim());
    if (parsed) {
      githubOwner = parsed.owner;
      githubRepo = parsed.repo;
    }
  } catch {
    // 没有 origin，或 remote 不是 GitHub：保持为空，由前端让用户手填。
  }

  return { repoRoot, githubOwner, githubRepo };
}
