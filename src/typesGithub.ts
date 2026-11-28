export type GitHubIssueState = "open" | "closed";

export interface GhLabel {
  name: string;
  color: string;
  description: string | null;
}

export interface GhMilestone {
  number: number;
  title: string;
  state: GitHubIssueState;
  dueOn: string | null;
  description: string | null;
}

export interface GhIssue {
  number: number;
  nodeId: string;
  title: string;
  state: GitHubIssueState;
  stateReason: string | null;
  createdAt: string;
  updatedAt: string;
  closedAt: string | null;
  url: string;
  body: string;
  author: string | null;
  labels: GhLabel[];
  milestone: GhMilestone | null;
  commentCount: number;
}

export interface GitHubStatus {
  authenticated: boolean;
  login: string | null;
  scopes: string[];
  repo: string | null;
}

export interface GhIssuePage {
  issues: GhIssue[];
  hasMore: boolean;
  /** 下一次请求应使用的起始 API 页码；没有更多时为 null。 */
  nextPage: number | null;
}

export interface IssuePatch {
  state?: "open" | "closed";
  addLabels?: string[];
  removeLabels?: string[];
}

export interface GhComment {
  id: number;
  author: string | null;
  body: string;
  createdAt: string;
  url: string;
}

export interface GhIssueCommitLink {
  issueNumber: number;
  commits: Array<{ hash: string; authoredAtMs: number; subject: string }>;
}

export interface CommitLinkScanResult {
  links: GhIssueCommitLink[];
  truncated: boolean;
}

export interface GhStatusOption {
  id: string;
  name: string;
  color: string | null;
}

export interface GhProjectSummary {
  id: string;
  number: number;
  title: string;
}

export interface GhProjectItemState {
  itemId: string;
  optionId: string | null;
}

export interface GhProjectBoard {
  projectId: string;
  fieldId: string;
  fieldName: string;
  options: GhStatusOption[];
  /** key 是 issue number；经 JSON 序列化后键为字符串，读取时用 String(number)。 */
  items: Record<number, GhProjectItemState>;
}
