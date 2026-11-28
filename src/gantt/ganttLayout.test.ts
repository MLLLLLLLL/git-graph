import { describe, expect, it } from "vitest";
import type { GhIssue } from "../typesGithub";
import {
  GROUP_HEADER_HEIGHT,
  NO_MILESTONE_TITLE,
  ROW_HEIGHT,
  issueTimeRange,
  layoutGantt,
} from "./ganttLayout";

function makeIssue(overrides: Partial<GhIssue>): GhIssue {
  return {
    number: 1,
    nodeId: "I_1",
    title: "测试 issue",
    state: "open",
    stateReason: null,
    createdAt: "2026-11-01T00:00:00Z",
    updatedAt: "2026-11-01T00:00:00Z",
    closedAt: null,
    url: "https://example.com",
    body: "",
    author: "alice",
    labels: [],
    milestone: null,
    commentCount: 0,
    ...overrides,
  };
}

const milestone = {
  number: 1,
  title: "v1.0",
  state: "open" as const,
  dueOn: null,
  description: null,
};

describe("layoutGantt", () => {
  it("按 milestone 分组，无 milestone 固定在最后", () => {
    const layout = layoutGantt([
      makeIssue({ number: 1, createdAt: "2026-11-05T00:00:00Z" }),
      makeIssue({ number: 2, createdAt: "2026-11-01T00:00:00Z", milestone }),
    ]);

    expect(layout.rows[0]).toMatchObject({ kind: "group", label: "v1.0（1）" });
    expect(layout.rows[1]).toMatchObject({ kind: "issue" });
    expect(layout.rows[2]).toMatchObject({ kind: "group", label: `${NO_MILESTONE_TITLE}（1）` });
  });

  it("组内按创建时间升序", () => {
    const layout = layoutGantt([
      makeIssue({ number: 1, createdAt: "2026-11-05T00:00:00Z" }),
      makeIssue({ number: 2, createdAt: "2026-11-01T00:00:00Z" }),
    ]);

    const issueRows = layout.rows.filter((row) => row.kind === "issue");
    expect(issueRows.map((row) => row.issue!.number)).toEqual([2, 1]);
  });

  it("总高度等于组头与行高之和", () => {
    const layout = layoutGantt([makeIssue({ number: 1 })]);
    expect(layout.height).toBe(GROUP_HEADER_HEIGHT + ROW_HEIGHT);
  });

  it("空列表时高度为 0", () => {
    const layout = layoutGantt([]);
    expect(layout.rows).toEqual([]);
    expect(layout.height).toBe(0);
  });
});

describe("issueTimeRange", () => {
  it("已关闭的 issue 用关闭时间作为终点", () => {
    const range = issueTimeRange(
      makeIssue({ createdAt: "2026-11-01T00:00:00Z", closedAt: "2026-11-03T00:00:00Z" }),
      Date.parse("2026-11-10T00:00:00Z"),
    );

    expect(range.openEnded).toBe(false);
    expect(range.startMs).toBe(Date.parse("2026-11-01T00:00:00Z"));
    expect(range.endMs).toBe(Date.parse("2026-11-03T00:00:00Z"));
  });

  it("未关闭的 issue 延伸到传入的当前时间", () => {
    const now = Date.parse("2026-11-10T00:00:00Z");
    const range = issueTimeRange(makeIssue({ createdAt: "2026-11-01T00:00:00Z" }), now);

    expect(range.openEnded).toBe(true);
    expect(range.endMs).toBe(now);
  });
});
