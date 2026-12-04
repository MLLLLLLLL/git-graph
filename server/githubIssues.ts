import type {
  GhComment,
  GhIssue,
  GhIssuePage,
  GhLabel,
  GhMilestone,
  GitHubStatus,
  IssuePatch,
} from "../src/typesGithub";
import { runGhApi } from "./githubCli";
import { GitHubError } from "./githubCli";
import { listAllPages } from "./githubPagination";
import { execInEnvironment, type Environment } from "./executor";

export interface RawIssue {
  number: number;
  node_id: string;
  title: string;
  state: "open" | "closed";
  state_reason: string | null;
  created_at: string;
  updated_at: string;
  closed_at: string | null;
  html_url: string;
  body: string | null;
  user: { login: string } | null;
  labels: Array<{ name: string; color: string; description: string | null }>;
  milestone: {
    number: number;
    title: string;
    state: "open" | "closed";
    due_on: string | null;
    description: string | null;
  } | null;
  comments: number;
  pull_request?: unknown;
}

function normalizeLabel(raw: { name: string; color: string; description: string | null }): GhLabel {
  return { name: raw.name, color: raw.color, description: raw.description };
}

function normalizeMilestone(raw: NonNullable<RawIssue["milestone"]>): GhMilestone {
  return {
    number: raw.number,
    title: raw.title,
    state: raw.state,
    dueOn: raw.due_on,
    description: raw.description,
  };
}

export function normalizeIssue(raw: RawIssue): GhIssue {
  return {
    number: raw.number,
    nodeId: raw.node_id,
    title: raw.title,
    state: raw.state,
    stateReason: raw.state_reason,
    createdAt: raw.created_at,
    updatedAt: raw.updated_at,
    closedAt: raw.closed_at,
    url: raw.html_url,
    body: raw.body ?? "",
    author: raw.user?.login ?? null,
    labels: raw.labels.map(normalizeLabel),
    milestone: raw.milestone ? normalizeMilestone(raw.milestone) : null,
    commentCount: raw.comments,
  };
}

const MAX_FETCH_ROUNDS = 3;

export async function listIssues(
  repo: string,
  env: Environment,
  page: number,
  perPage: number,
): Promise<GhIssuePage> {
  const collected: GhIssue[] = [];
  let apiPage = Math.max(1, Math.floor(page));
  let exhausted = false;

  for (let round = 0; round < MAX_FETCH_ROUNDS; round++) {
    const raw = await runGhApi<RawIssue[]>(env, [
      `repos/${repo}/issues?state=all&per_page=100&page=${apiPage}`,
    ]);
    exhausted = raw.length < 100;
    for (const item of raw) {
      if (!item.pull_request) {
        collected.push(normalizeIssue(item));
      }
    }
    apiPage += 1;
    if (exhausted || collected.length >= perPage) {
      break;
    }
  }

  // 不截断到 perPage：补位循环可能多收几条，截掉它们会让下一页从后面继续，
  // 被丢掉的条目永远取不到。调用方按 nextPage 续拉即可。
  return {
    issues: collected,
    hasMore: !exhausted,
    nextPage: exhausted ? null : apiPage,
  };
}

export async function getStatus(repo: string | null, env: Environment): Promise<GitHubStatus> {
  try {
    const user = await runGhApi<{ login: string }>(env, ["user"]);
    const scopes = await readScopes(env);
    return { authenticated: true, login: user.login, scopes, repo };
  } catch (error) {
    if (error instanceof GitHubError && error.statusCode === 401) {
      return { authenticated: false, login: null, scopes: [], repo };
    }
    throw error;
  }
}

async function readScopes(env: Environment): Promise<string[]> {
  try {
    const { stdout } = await execInEnvironment(env, "gh", ["auth", "status"], {
      timeoutMs: 15_000,
    });
    return parseScopes(stdout);
  } catch (error) {
    const stderr = (error as { stderr?: string }).stderr ?? "";
    return parseScopes(stderr);
  }
}

function parseScopes(text: string): string[] {
  const match = /Token scopes:(.+)/i.exec(text);
  if (!match) {
    return [];
  }
  return match[1]!
    .split(",")
    .map((scope) => scope.trim().replace(/^'|'$/g, "").replace(/"/g, ""))
    .filter(Boolean);
}

export interface CreateIssueInput {
  title: string;
  body?: string;
  labels?: string[];
}

export async function createIssue(
  repo: string,
  env: Environment,
  input: CreateIssueInput,
): Promise<GhIssue> {
  const title = input.title.trim();
  if (!title) {
    throw new GitHubError("issue 标题不能为空", 400);
  }

  const args = [`repos/${repo}/issues`, "--method", "POST", "-f", `title=${title}`];
  if (input.body?.trim()) {
    args.push("-f", `body=${input.body}`);
  }
  for (const label of input.labels ?? []) {
    args.push("-f", `labels[]=${label}`);
  }

  const created = await runGhApi<RawIssue>(env, args);
  return normalizeIssue(created);
}

export async function patchIssue(
  repo: string,
  env: Environment,
  issueNumber: number,
  patch: IssuePatch,
): Promise<GhIssue> {
  const args = [`repos/${repo}/issues/${issueNumber}`, "--method", "PATCH"];

  if (patch.state) {
    args.push("-f", `state=${patch.state}`);
  }

  const hasLabelChange =
    (patch.addLabels?.length ?? 0) > 0 || (patch.removeLabels?.length ?? 0) > 0;

  if (hasLabelChange) {
    // GitHub 的 PATCH 会整体替换 labels 数组，必须先读当前标签再合并。
    const current = await runGhApi<RawIssue>(env, [`repos/${repo}/issues/${issueNumber}`]);
    const kept = current.labels
      .map((label) => label.name)
      .filter((name) => !(patch.removeLabels ?? []).includes(name));
    const merged = Array.from(new Set([...kept, ...(patch.addLabels ?? [])]));
    if (merged.length === 0) {
      // gh 用不带值的 key[] 表示空数组；否则清空全部标签时不会带上 labels 字段。
      args.push("-f", "labels[]");
    } else {
      for (const label of merged) {
        args.push("-f", `labels[]=${label}`);
      }
    }
  }

  const updated = await runGhApi<RawIssue>(env, args);
  return normalizeIssue(updated);
}

interface RawComment {
  id: number;
  body: string | null;
  created_at: string;
  html_url: string;
  user: { login: string } | null;
}

function normalizeComment(raw: RawComment): GhComment {
  return {
    id: raw.id,
    author: raw.user?.login ?? null,
    body: raw.body ?? "",
    createdAt: raw.created_at,
    url: raw.html_url,
  };
}

export async function getIssue(
  repo: string,
  env: Environment,
  issueNumber: number,
): Promise<GhIssue> {
  const raw = await runGhApi<RawIssue>(env, [`repos/${repo}/issues/${issueNumber}`]);
  return normalizeIssue(raw);
}

export async function listComments(
  repo: string,
  env: Environment,
  issueNumber: number,
): Promise<GhComment[]> {
  const raw = await listAllPages<RawComment>(env, `repos/${repo}/issues/${issueNumber}/comments`);
  return raw.map(normalizeComment);
}

export async function createComment(
  repo: string,
  env: Environment,
  issueNumber: number,
  body: string,
): Promise<GhComment> {
  const trimmed = body.trim();
  if (!trimmed) {
    throw new GitHubError("评论内容不能为空", 400);
  }

  const raw = await runGhApi<RawComment>(env, [
    `repos/${repo}/issues/${issueNumber}/comments`,
    "--method",
    "POST",
    "-f",
    `body=${trimmed}`,
  ]);
  return normalizeComment(raw);
}
