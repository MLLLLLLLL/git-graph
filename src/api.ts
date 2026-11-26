import type { GitCommitGraphResult } from "./types";

export async function fetchCommitGraph(
  repoPath: string,
  maxCount: number,
  skip: number,
): Promise<GitCommitGraphResult> {
  const params = new URLSearchParams({ maxCount: String(maxCount), skip: String(skip) });
  if (repoPath) {
    params.set("path", repoPath);
  }

  const response = await fetch(`/api/git-graph?${params.toString()}`);
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? `请求失败（${response.status}）`);
  }

  return (await response.json()) as GitCommitGraphResult;
}
