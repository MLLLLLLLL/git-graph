import type { GhIssue, GhProjectItemState, GhStatusOption, IssuePatch } from "../typesGithub";

export type StatusSource =
  | { kind: "label"; prefix: string }
  | { kind: "state" }
  | {
      kind: "project";
      projectId: string;
      fieldId: string;
      options: GhStatusOption[];
      items: Record<number, GhProjectItemState>;
    };

export interface BoardColumn {
  id: string;
  title: string;
}

export interface StatusStrategy {
  kind: StatusSource["kind"];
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
  const columns = labelColumns(prefix);
  const known = new Set(columns.map((column) => column.id));

  return {
    kind: "label",
    columns: [...columns, NONE_COLUMN],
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
    kind: "state",
    columns: [...STATE_COLUMNS],
    columnOf(issue) {
      return issue.state;
    },
    patchFor(_issue, toColumnId) {
      return { state: toColumnId === "closed" ? "closed" : "open" };
    },
  };
}

function createProjectStrategy(
  source: Extract<StatusSource, { kind: "project" }>,
): StatusStrategy {
  return {
    kind: "project",
    columns: [
      ...source.options.map((option) => ({ id: option.id, title: option.name })),
      NONE_COLUMN,
    ],
    columnOf(issue) {
      // JSON 序列化后键是字符串，用 number 索引照样命中。
      const state = source.items[issue.number];
      return state?.optionId ?? NONE_COLUMN.id;
    },
    patchFor() {
      // project 模式由调用方走 GraphQL mutation，不产出 issue patch。
      return {};
    },
  };
}

export function createStatusStrategy(source: StatusSource): StatusStrategy {
  if (source.kind === "state") {
    return createStateStrategy();
  }
  if (source.kind === "project") {
    return createProjectStrategy(source);
  }
  return createLabelStrategy(source.prefix);
}
