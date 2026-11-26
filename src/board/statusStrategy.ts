import type { GhIssue, IssuePatch } from "../typesGithub";

export type StatusSource = { kind: "label"; prefix: string } | { kind: "state" };

export interface BoardColumn {
  id: string;
  title: string;
}

export interface StatusStrategy {
  columns: BoardColumn[];
  columnOf(issue: GhIssue): string;
  patchFor(issue: GhIssue, toColumnId: string): IssuePatch;
}

const NONE_COLUMN: BoardColumn = { id: "none", title: "未分类" };

const STATE_COLUMNS: BoardColumn[] = [
  { id: "open", title: "待处理" },
  { id: "closed", title: "已关闭" },
];

function labelColumns(prefix: string): BoardColumn[] {
  return [
    { id: `${prefix}todo`, title: "待办" },
    { id: `${prefix}in-progress`, title: "进行中" },
    { id: `${prefix}done`, title: "已完成" },
  ];
}

function createLabelStrategy(prefix: string): StatusStrategy {
  const known = new Set(labelColumns(prefix).map((column) => column.id));

  return {
    // "none" 只作为归列与拖拽目标的虚拟列 id，不渲染成实际看板列
    columns: labelColumns(prefix),
    columnOf(issue) {
      const match = issue.labels.find(
        (label) => label.name.startsWith(prefix) && known.has(label.name),
      );
      return match ? match.name : NONE_COLUMN.id;
    },
    patchFor(issue, toColumnId) {
      const removeLabels = issue.labels
        .map((label) => label.name)
        .filter((name) => name.startsWith(prefix));
      if (toColumnId === NONE_COLUMN.id) {
        return removeLabels.length > 0 ? { removeLabels } : {};
      }
      return {
        addLabels: [toColumnId],
        ...(removeLabels.length > 0 ? { removeLabels } : {}),
      };
    },
  };
}

function createStateStrategy(): StatusStrategy {
  return {
    columns: STATE_COLUMNS,
    columnOf(issue) {
      return issue.state;
    },
    patchFor(_issue, toColumnId) {
      return { state: toColumnId === "closed" ? "closed" : "open" };
    },
  };
}

export function createStatusStrategy(source: StatusSource): StatusStrategy {
  return source.kind === "state" ? createStateStrategy() : createLabelStrategy(source.prefix);
}
