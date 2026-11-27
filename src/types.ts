export type GitCommitGraphRefKind = "head" | "branch" | "remote" | "tag";

export interface GitCommitGraphRef {
  name: string;
  kind: GitCommitGraphRefKind;
}

export interface GitCommitGraphCommit {
  hash: string;
  parents: string[];
  refs: GitCommitGraphRef[];
  subject: string;
  authorName: string | null;
  authoredAtMs: number | null;
}

export interface GitCommitGraphResult {
  commits: GitCommitGraphCommit[];
  hasMore: boolean;
  repoRoot: string;
  env?: string;
}

export type EnvironmentKind = "local" | "wsl" | "ssh";

export interface Environment {
  id: string;
  kind: EnvironmentKind;
  label: string;
}

export interface EnvironmentListResult {
  environments: Environment[];
  wslSupported: boolean;
  wslAvailable: boolean;
}

export interface RepoInfo {
  repoRoot: string;
  githubOwner: string | null;
  githubRepo: string | null;
}
