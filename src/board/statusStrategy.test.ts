import { describe, expect, it } from "vitest";
import { createStatusStrategy } from "./statusStrategy";
import type { GhIssue } from "../typesGithub";

function makeIssue(overrides: Partial<GhIssue>): GhIssue {
  return {
    number: 1,
    nodeId: "I_1",
    title: "测试",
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

describe("label 策略", () => {
  const strategy = createStatusStrategy({ kind: "label", prefix: "status:" });

  it("包含未分类列", () => {
    expect(strategy.columns.map((column) => column.id)).toEqual([
      "status:todo",
      "status:in-progress",
      "status:done",
      "none",
    ]);
  });

  it("按标签归列", () => {
    const issue = makeIssue({ labels: [{ name: "status:in-progress", color: "fff", description: null }] });
    expect(strategy.columnOf(issue)).toBe("status:in-progress");
  });

  it("无匹配标签落到 none 列", () => {
    const issue = makeIssue({ labels: [{ name: "bug", color: "fff", description: null }] });
    expect(strategy.columnOf(issue)).toBe("none");
  });

  it("多个 status 标签时取第一个已知列", () => {
    const issue = makeIssue({
      labels: [
        { name: "status:done", color: "fff", description: null },
        { name: "status:todo", color: "fff", description: null },
      ],
    });
    expect(strategy.columnOf(issue)).toBe("status:done");
  });

  it("移动到目标列时替换其它 status 标签", () => {
    const issue = makeIssue({
      labels: [
        { name: "status:todo", color: "fff", description: null },
        { name: "bug", color: "fff", description: null },
      ],
    });
    expect(strategy.patchFor(issue, "status:done")).toEqual({
      addLabels: ["status:done"],
      removeLabels: ["status:todo"],
    });
  });

  it("移出到 none 列时只移除 status 标签", () => {
    const issue = makeIssue({ labels: [{ name: "status:todo", color: "fff", description: null }] });
    expect(strategy.patchFor(issue, "none")).toEqual({
      removeLabels: ["status:todo"],
    });
  });

  it("移除所有 prefix 标签，包括未知列", () => {
    const issue = makeIssue({
      labels: [
        { name: "status:todo", color: "fff", description: null },
        { name: "status:blocked", color: "fff", description: null },
        { name: "bug", color: "fff", description: null },
      ],
    });
    expect(strategy.patchFor(issue, "status:done")).toEqual({
      addLabels: ["status:done"],
      removeLabels: ["status:todo", "status:blocked"],
    });
  });

  it("跳过未知前缀标签，取后续已知列", () => {
    const issue = makeIssue({
      labels: [
        { name: "status:blocked", color: "fff", description: null },
        { name: "status:todo", color: "fff", description: null },
      ],
    });
    expect(strategy.columnOf(issue)).toBe("status:todo");
  });
});

describe("state 策略", () => {
  const strategy = createStatusStrategy({ kind: "state" });

  it("固定两列", () => {
    expect(strategy.columns.map((column) => column.id)).toEqual(["open", "closed"]);
  });

  it("按 state 归列", () => {
    expect(strategy.columnOf(makeIssue({ state: "closed" }))).toBe("closed");
  });

  it("移动到 closed 生成 state 补丁", () => {
    expect(strategy.patchFor(makeIssue({}), "closed")).toEqual({ state: "closed" });
  });
});
