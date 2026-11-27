import type { GhIssue, GhIssuePage, GitHubStatus, IssuePatch } from "./typesGithub";

async function readError(response: Response): Promise<string> {
  const body = (await response.json().catch(() => null)) as { error?: string } | null;
  return body?.error ?? `请求失败（${response.status}）`;
}

async function requestJson<T>(input: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(input, init);
  } catch {
    throw new Error("网络请求失败，请检查网络或 API 服务是否在运行");
  }
  if (!response.ok) {
    throw new Error(await readError(response));
  }
  return (await response.json()) as T;
}

export async function fetchGitHubStatus(repo: string, env: string): Promise<GitHubStatus> {
  const params = new URLSearchParams();
  if (repo) {
    params.set("repo", repo);
  }
  if (env) {
    params.set("env", env);
  }
  return requestJson<GitHubStatus>(`/api/github/status?${params.toString()}`);
}

export async function fetchIssues(
  repo: string,
  env: string,
  page = 1,
  perPage = 100,
): Promise<GhIssuePage> {
  const params = new URLSearchParams({
    repo,
    env,
    page: String(page),
    perPage: String(perPage),
  });
  return requestJson<GhIssuePage>(`/api/github/issues?${params.toString()}`);
}

export interface CreateIssueInput {
  title: string;
  body?: string;
  labels?: string[];
}

export async function createIssue(
  repo: string,
  env: string,
  input: CreateIssueInput,
): Promise<GhIssue> {
  const params = new URLSearchParams({ repo, env });
  return requestJson<GhIssue>(`/api/github/issues?${params.toString()}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export async function patchIssue(
  repo: string,
  env: string,
  issueNumber: number,
  patch: IssuePatch,
): Promise<GhIssue> {
  const params = new URLSearchParams({ repo, env });
  return requestJson<GhIssue>(`/api/github/issues/${issueNumber}?${params.toString()}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
}
