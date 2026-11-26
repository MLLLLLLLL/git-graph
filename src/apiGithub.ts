import type { GhIssue, GhIssuePage, GitHubStatus, IssuePatch } from "./typesGithub";

async function readError(response: Response): Promise<string> {
  const body = (await response.json().catch(() => null)) as { error?: string } | null;
  return body?.error ?? `请求失败（${response.status}）`;
}

export async function fetchGitHubStatus(repo: string): Promise<GitHubStatus> {
  const params = new URLSearchParams();
  if (repo) {
    params.set("repo", repo);
  }
  const response = await fetch(`/api/github/status?${params.toString()}`);
  if (!response.ok) {
    throw new Error(await readError(response));
  }
  return (await response.json()) as GitHubStatus;
}

export async function fetchIssues(
  repo: string,
  page = 1,
  perPage = 100,
): Promise<GhIssuePage> {
  const params = new URLSearchParams({
    repo,
    page: String(page),
    perPage: String(perPage),
  });
  const response = await fetch(`/api/github/issues?${params.toString()}`);
  if (!response.ok) {
    throw new Error(await readError(response));
  }
  return (await response.json()) as GhIssuePage;
}

export interface CreateIssueInput {
  title: string;
  body?: string;
  labels?: string[];
}

export async function createIssue(repo: string, input: CreateIssueInput): Promise<GhIssue> {
  const params = new URLSearchParams({ repo });
  const response = await fetch(`/api/github/issues?${params.toString()}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!response.ok) {
    throw new Error(await readError(response));
  }
  return (await response.json()) as GhIssue;
}

export async function patchIssue(
  repo: string,
  issueNumber: number,
  patch: IssuePatch,
): Promise<GhIssue> {
  const params = new URLSearchParams({ repo });
  const response = await fetch(`/api/github/issues/${issueNumber}?${params.toString()}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
  if (!response.ok) {
    throw new Error(await readError(response));
  }
  return (await response.json()) as GhIssue;
}
