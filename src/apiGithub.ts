import type { GhIssuePage, GitHubStatus } from "./typesGithub";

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
