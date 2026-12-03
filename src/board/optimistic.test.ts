import { describe, expect, it } from "vitest";
import type { GhIssue } from "../typesGithub";
import { applyPatchLocally } from "./optimistic";
import { createStatusStrategy } from "./statusStrategy";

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

const bug = { name: "bug", color: "d73a4a", description: null };
const statusTodo = { name: "status:todo", color: "111111", description: null };

describe("applyPatchLocally", () => {
  it("只改目标 issue，其它条目的引用保持不变", () => {
    const first = makeIssue({ number: 1 });
    const second = makeIssue({ number: 2 });
    const result = applyPatchLocally([first, second], 2, { addLabels: ["status:done"] });

    expect(result[0]).toBe(first);
    expect(result[1]).not.toBe(second);
  });

  it("移除命中的标签并追加新标签", () => {
    const issue = makeIssue({ labels: [statusTodo, bug] });
    const result = applyPatchLocally([issue], 1, {
      addLabels: ["status:done"],
      removeLabels: ["status:todo"],
    });

    expect(result[0]!.labels.map((label) => label.name)).toEqual(["bug", "status:done"]);
  });

  it("清空全部标签时不会残留旧标签", () => {
    const issue = makeIssue({ labels: [statusTodo] });
    const result = applyPatchLocally([issue], 1, { removeLabels: ["status:todo"] });

    expect(result[0]!.labels).toEqual([]);
  });

  it("改为 closed 时写入关闭时间，已有时间不覆盖", () => {
    const fresh = applyPatchLocally([makeIssue({ number: 1 })], 1, { state: "closed" });
    expect(fresh[0]!.state).toBe("closed");
    expect(typeof fresh[0]!.closedAt).toBe("string");

    const already = makeIssue({ state: "closed", closedAt: "2026-11-02T00:00:00Z" });
    const kept = applyPatchLocally([already], 1, { state: "closed" });
    expect(kept[0]!.closedAt).toBe("2026-11-02T00:00:00Z");
  });

  it("改回 open 时清空关闭时间", () => {
    const issue = makeIssue({ state: "closed", closedAt: "2026-11-02T00:00:00Z" });
    const result = applyPatchLocally([issue], 1, { state: "open" });

    expect(result[0]!.state).toBe("open");
    expect(result[0]!.closedAt).toBeNull();
  });

  it("空补丁不改变任何字段", () => {
    const issue = makeIssue({ labels: [bug] });
    const result = applyPatchLocally([issue], 1, {});

    expect(result[0]!.labels).toEqual([bug]);
    expect(result[0]!.state).toBe("open");
  });

  it("目标编号不存在时原样返回列表内容", () => {
    const issue = makeIssue({ number: 1 });
    const result = applyPatchLocally([issue], 99, { addLabels: ["x"] });

    expect(result).toHaveLength(1);
    expect(result[0]).toBe(issue);
  });

  it("标签列移动与撤销使用同一策略，撤销后恢复原状态", () => {
    const strategy = createStatusStrategy({ kind: "label", prefix: "status:" });
    const original = makeIssue({ labels: [statusTodo, bug] });
    const moved = applyPatchLocally([original], 1, strategy.patchFor(original, "status:done"));
    const target = moved[0]!;
    const restored = applyPatchLocally(moved, 1, strategy.patchFor(target, "status:todo"));

    expect(strategy.columnOf(target)).toBe("status:done");
    expect(strategy.columnOf(restored[0]!)).toBe("status:todo");
    expect(restored[0]!.labels.map((label) => label.name).sort()).toEqual(
      original.labels.map((label) => label.name).sort(),
    );
  });

  it("开关状态撤销后恢复 open 并清除临时关闭时间", () => {
    const strategy = createStatusStrategy({ kind: "state" });
    const original = makeIssue({ number: 1 });
    const moved = applyPatchLocally([original], 1, strategy.patchFor(original, "closed"));
    const target = moved[0]!;
    const restored = applyPatchLocally(moved, 1, strategy.patchFor(target, "open"));

    expect(target.state).toBe("closed");
    expect(restored[0]!.state).toBe(original.state);
    expect(restored[0]!.closedAt).toBe(original.closedAt);
  });
});
