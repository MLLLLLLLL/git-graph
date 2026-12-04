import { withAccessToken } from "./accessToken";
import type {
  Environment,
  EnvironmentListResult,
  GitCommitGraphResult,
  RepoInfo,
} from "./types";

async function readError(response: Response): Promise<string> {
  const body = (await response.json().catch(() => null)) as { error?: string } | null;
  return body?.error ?? `请求失败（${response.status}）`;
}

async function requestJson<T>(input: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(input, withAccessToken(init));
  } catch {
    throw new Error("网络请求失败，请检查 API 服务是否在运行");
  }
  if (!response.ok) {
    throw new Error(await readError(response));
  }
  return (await response.json()) as T;
}

export async function fetchCommitGraph(
  repoPath: string,
  env: string,
  maxCount: number,
  skip: number,
): Promise<GitCommitGraphResult> {
  const params = new URLSearchParams({
    env,
    maxCount: String(maxCount),
    skip: String(skip),
  });
  if (repoPath) {
    params.set("path", repoPath);
  }

  return requestJson<GitCommitGraphResult>(`/api/git-graph?${params.toString()}`);
}

export async function fetchEnvironments(): Promise<EnvironmentListResult> {
  return requestJson<EnvironmentListResult>("/api/environments");
}

export interface AddSshInput {
  label?: string;
  user: string;
  host: string;
  port?: number | null;
}

export async function createEnvironment(input: AddSshInput): Promise<Environment> {
  return requestJson<Environment>("/api/environments", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export async function deleteEnvironment(id: string): Promise<void> {
  let response: Response;
  try {
    response = await fetch(
      `/api/environments/${encodeURIComponent(id)}`,
      withAccessToken({ method: "DELETE" }),
    );
  } catch {
    throw new Error("网络请求失败，请检查 API 服务是否在运行");
  }
  if (!response.ok) {
    throw new Error(await readError(response));
  }
}

export async function testEnvironmentConnection(id: string): Promise<void> {
  await requestJson<{ ok: boolean }>(`/api/environments/${encodeURIComponent(id)}/test`, {
    method: "POST",
  });
}

export async function fetchRepoInfo(repoPath: string, env: string): Promise<RepoInfo> {
  const params = new URLSearchParams({ path: repoPath, env });
  return requestJson<RepoInfo>(`/api/repo-info?${params.toString()}`);
}
