import type { GhIssue } from "../typesGithub";

export const GROUP_HEADER_HEIGHT = 28;
export const ROW_HEIGHT = 26;
export const NO_MILESTONE_TITLE = "无里程碑";

export interface GanttRow {
  kind: "group" | "issue";
  label: string;
  y: number;
  height: number;
  issue?: GhIssue;
}

export interface GanttLayout {
  rows: GanttRow[];
  height: number;
}

/**
 * 按 milestone 分组，组内按创建时间升序；没有 milestone 的固定排在最后。
 */
export function layoutGantt(issues: readonly GhIssue[]): GanttLayout {
  const byMilestone = new Map<string, GhIssue[]>();
  for (const issue of issues) {
    const title = issue.milestone?.title ?? NO_MILESTONE_TITLE;
    const bucket = byMilestone.get(title);
    if (bucket) {
      bucket.push(issue);
    } else {
      byMilestone.set(title, [issue]);
    }
  }

  const ordered = [...byMilestone.entries()]
    .map(([title, items]) => ({
      title,
      items: [...items].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)),
    }))
    .sort((a, b) => {
      if (a.title === NO_MILESTONE_TITLE) return 1;
      if (b.title === NO_MILESTONE_TITLE) return -1;
      return Date.parse(a.items[0]!.createdAt) - Date.parse(b.items[0]!.createdAt);
    });

  const rows: GanttRow[] = [];
  let y = 0;

  for (const group of ordered) {
    rows.push({
      kind: "group",
      label: `${group.title}（${group.items.length}）`,
      y,
      height: GROUP_HEADER_HEIGHT,
    });
    y += GROUP_HEADER_HEIGHT;

    for (const issue of group.items) {
      rows.push({ kind: "issue", label: issue.title, y, height: ROW_HEIGHT, issue });
      y += ROW_HEIGHT;
    }
  }

  return { rows, height: y };
}

export interface IssueTimeRange {
  startMs: number;
  endMs: number;
  /** 未关闭的 issue，条延伸到今天并用虚线收尾。 */
  openEnded: boolean;
}

export function issueTimeRange(issue: GhIssue, nowMs: number): IssueTimeRange {
  const startMs = Date.parse(issue.createdAt);
  if (issue.closedAt) {
    return { startMs, endMs: Date.parse(issue.closedAt), openEnded: false };
  }
  return { startMs, endMs: nowMs, openEnded: true };
}
