import { describe, expect, it } from "vitest";
import { normalizeIssue } from "./githubIssues";

const rawIssue = {
  number: 12,
  node_id: "I_abc",
  title: "修复空仓库崩溃",
  state: "closed" as const,
  state_reason: "completed",
  created_at: "2026-11-01T02:00:00Z",
  updated_at: "2026-11-02T02:00:00Z",
  closed_at: "2026-11-02T02:00:00Z",
  html_url: "https://github.com/o/r/issues/12",
  body: "描述",
  user: { login: "alice" },
  labels: [{ name: "bug", color: "d73a4a", description: null }],
  milestone: null,
  comments: 3,
};

describe("normalizeIssue", () => {
  it("把 snake_case 转成 camelCase", () => {
    const issue = normalizeIssue(rawIssue);
    expect(issue.number).toBe(12);
    expect(issue.nodeId).toBe("I_abc");
    expect(issue.stateReason).toBe("completed");
    expect(issue.createdAt).toBe("2026-11-01T02:00:00Z");
    expect(issue.closedAt).toBe("2026-11-02T02:00:00Z");
    expect(issue.url).toBe("https://github.com/o/r/issues/12");
  });

  it("展开标签对象并保留颜色", () => {
    const issue = normalizeIssue(rawIssue);
    expect(issue.labels).toEqual([{ name: "bug", color: "d73a4a", description: null }]);
  });

  it("作者缺失时置 null", () => {
    const issue = normalizeIssue({ ...rawIssue, user: null });
    expect(issue.author).toBeNull();
  });

  it("body 为 null 时给空串", () => {
    const issue = normalizeIssue({ ...rawIssue, body: null });
    expect(issue.body).toBe("");
  });

  it("milestone 归一化 dueOn", () => {
    const issue = normalizeIssue({
      ...rawIssue,
      milestone: {
        number: 1,
        title: "v1.0",
        state: "open",
        due_on: "2026-12-01T00:00:00Z",
        description: null,
      },
    });
    expect(issue.milestone).toEqual({
      number: 1,
      title: "v1.0",
      state: "open",
      dueOn: "2026-12-01T00:00:00Z",
      description: null,
    });
  });
});
