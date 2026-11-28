import type { GhIssue, IssuePatch } from "../typesGithub";

/**
 * 把一次补丁应用到本地列表里的某一条 issue，用于拖拽后的乐观更新。
 * 合并规则与后端 patchIssue 保持一致：先按 removeLabels 过滤，再追加 addLabels。
 */
export function applyPatchLocally(
  issues: GhIssue[],
  issueNumber: number,
  patch: IssuePatch,
): GhIssue[] {
  return issues.map((issue) => {
    if (issue.number !== issueNumber) {
      return issue;
    }

    const labels = issue.labels
      .filter((label) => !(patch.removeLabels ?? []).includes(label.name))
      .concat(
        (patch.addLabels ?? []).map((name) => ({ name, color: "888888", description: null })),
      );
    const state = patch.state ?? issue.state;

    return {
      ...issue,
      labels,
      state,
      closedAt: state === "closed" ? (issue.closedAt ?? new Date().toISOString()) : null,
    };
  });
}
