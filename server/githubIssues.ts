import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { GhIssue, GhIssuePage, GhLabel, GhMilestone, GitHubStatus } from "../src/typesGithub";
import { runGhApi } from "./githubCli";
import { GitHubError } from "./githubCli";

const execFileAsync = promisify(execFile);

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

export async function listIssues(
  repo: string,
  page: number,
  perPage: number,
): Promise<GhIssuePage> {
  const raw = await runGhApi<RawIssue[]>([
    `repos/${repo}/issues?state=all&per_page=${perPage}&page=${page}`,
  ]);
  const visible = raw.filter((item) => !item.pull_request);
  return {
    issues: visible.map(normalizeIssue),
    hasMore: raw.length === perPage,
  };
}

export async function getStatus(repo: string | null): Promise<GitHubStatus> {
  try {
    const user = await runGhApi<{ login: string }>(["user"]);
    const scopes = await readScopes();
    return { authenticated: true, login: user.login, scopes, repo };
  } catch (error) {
    if (error instanceof GitHubError && error.statusCode === 401) {
      return { authenticated: false, login: null, scopes: [], repo };
    }
    throw error;
  }
}

async function readScopes(): Promise<string[]> {
  try {
    const { stdout } = await execFileAsync("gh", ["auth", "status"], { encoding: "utf8" });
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
