import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./githubCli", () => ({
  runGhApi: vi.fn(),
  GitHubError: class GitHubError extends Error {
    constructor(message: string, readonly statusCode: number) {
      super(message);
    }
  },
}));

vi.mock("./executor", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./executor")>();
  return { ...actual, execInEnvironment: vi.fn() };
});

import { GitHubError, runGhApi } from "./githubCli";
import { execInEnvironment } from "./executor";
import type { Environment } from "./executor";
import { createIssue, getStatus, listIssues, normalizeIssue, patchIssue } from "./githubIssues";

const mockRunGhApi = vi.mocked(runGhApi);
const mockExecInEnvironment = vi.mocked(execInEnvironment);
const TEST_ENV: Environment = { id: "local", kind: "local", label: "本机" };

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

function rawListItem(number: number, isPr = false) {
  return {
    number,
    node_id: `I_${number}`,
    title: `issue ${number}`,
    state: "open" as const,
    state_reason: null,
    created_at: "2026-11-01T00:00:00Z",
    updated_at: "2026-11-01T00:00:00Z",
    closed_at: null,
    html_url: `https://github.com/o/r/issues/${number}`,
    body: null,
    user: null,
    labels: [],
    milestone: null,
    comments: 0,
    ...(isPr ? { pull_request: { url: "x" } } : {}),
  };
}

describe("listIssues 分页补位", () => {
  beforeEach(() => {
    mockRunGhApi.mockReset();
  });

  it("上游不足 100 条时提前终止", async () => {
    mockRunGhApi.mockResolvedValueOnce([rawListItem(1), rawListItem(2)]);

    const result = await listIssues("o/r", TEST_ENV, 1,100);

    expect(result.issues).toHaveLength(2);
    expect(result.hasMore).toBe(false);
    expect(result.nextPage).toBeNull();
    expect(mockRunGhApi).toHaveBeenCalledTimes(1);
  });

  it("PR 混入时补位凑够 perPage", async () => {
    // 第一轮 100 条里 60 条是 PR，只留下 40 条；第二轮再补 20 条可见 issue。
    const first = Array.from({ length: 100 }, (_, index) => rawListItem(index + 1, index % 10 < 6));
    const second = Array.from({ length: 100 }, (_, index) => rawListItem(index + 1001, index % 10 < 8));
    mockRunGhApi.mockResolvedValueOnce(first).mockResolvedValueOnce(second);

    const result = await listIssues("o/r", TEST_ENV, 1,50);

    expect(mockRunGhApi).toHaveBeenCalledTimes(2);
    // 补位会多收几条，不能让它们被切掉，否则下一页会跳过这些条目。
    expect(result.issues).toHaveLength(60);
    expect(result.nextPage).toBe(3);
    expect(mockRunGhApi).toHaveBeenNthCalledWith(1, TEST_ENV, [
      "repos/o/r/issues?state=all&per_page=100&page=1",
    ]);
    expect(mockRunGhApi).toHaveBeenNthCalledWith(2, TEST_ENV, [
      "repos/o/r/issues?state=all&per_page=100&page=2",
    ]);
  });

  it("最多拉 3 轮", async () => {
    const page = Array.from({ length: 100 }, (_, index) => rawListItem(index + 1, true));
    mockRunGhApi.mockResolvedValue(page);

    const result = await listIssues("o/r", TEST_ENV, 1,100);

    expect(mockRunGhApi).toHaveBeenCalledTimes(3);
    expect(result.issues).toHaveLength(0);
    expect(result.hasMore).toBe(true);
    expect(result.nextPage).toBe(4);
  });

  it("一轮就凑够时保留全部可见条目", async () => {
    // 100 条原始里 30 条可见，perPage=10 只需一轮即可满足。
    const page = Array.from({ length: 100 }, (_, index) => rawListItem(index + 1, index % 10 < 7));
    mockRunGhApi.mockResolvedValueOnce(page);

    const result = await listIssues("o/r", TEST_ENV, 1,10);

    expect(mockRunGhApi).toHaveBeenCalledTimes(1);
    expect(result.issues).toHaveLength(30);
    expect(result.hasMore).toBe(true);
    expect(result.nextPage).toBe(2);
  });
});

describe("createIssue", () => {
  beforeEach(() => {
    mockRunGhApi.mockReset();
  });

  it("按 gh 语法拼装 title、body 与 labels[]", async () => {
    mockRunGhApi.mockResolvedValueOnce({ ...rawIssue, number: 99 });

    const created = await createIssue("o/r", TEST_ENV, {
      title: "  新 issue  ",
      body: "正文\n第二行",
      labels: ["bug", "status:todo"],
    });

    expect(mockRunGhApi).toHaveBeenCalledWith(TEST_ENV, [
      "repos/o/r/issues",
      "--method",
      "POST",
      "-f",
      "title=新 issue",
      "-f",
      "body=正文\n第二行",
      "-f",
      "labels[]=bug",
      "-f",
      "labels[]=status:todo",
    ]);
    expect(created.number).toBe(99);
  });

  it("标题为空或只有空白时抛 400 且不发请求", async () => {
    await expect(createIssue("o/r", TEST_ENV, { title: "   " })).rejects.toMatchObject({
      message: "issue 标题不能为空",
      statusCode: 400,
    });
    await expect(createIssue("o/r", TEST_ENV, { title: "" })).rejects.toMatchObject({
      statusCode: 400,
    });
    expect(mockRunGhApi).not.toHaveBeenCalled();
  });

  it("body 为空时不发送 body 字段", async () => {
    mockRunGhApi.mockResolvedValueOnce(rawIssue);

    await createIssue("o/r", TEST_ENV, { title: "只有标题", body: "  " });

    expect(mockRunGhApi).toHaveBeenCalledWith(TEST_ENV, [
      "repos/o/r/issues",
      "--method",
      "POST",
      "-f",
      "title=只有标题",
    ]);
  });
});

describe("patchIssue", () => {
  beforeEach(() => {
    mockRunGhApi.mockReset();
  });

  it("先读当前标签，再提交合并后的完整数组", async () => {
    mockRunGhApi
      .mockResolvedValueOnce({
        ...rawIssue,
        labels: [
          { name: "status:todo", color: "111111", description: null },
          { name: "bug", color: "d73a4a", description: null },
        ],
      })
      .mockResolvedValueOnce({
        ...rawIssue,
        labels: [
          { name: "bug", color: "d73a4a", description: null },
          { name: "status:done", color: "222222", description: null },
        ],
      });

    const updated = await patchIssue("o/r", TEST_ENV, 12, {
      addLabels: ["status:done"],
      removeLabels: ["status:todo"],
    });

    expect(mockRunGhApi).toHaveBeenNthCalledWith(1, TEST_ENV, ["repos/o/r/issues/12"]);
    expect(mockRunGhApi).toHaveBeenNthCalledWith(2, TEST_ENV, [
      "repos/o/r/issues/12",
      "--method",
      "PATCH",
      "-f",
      "labels[]=bug",
      "-f",
      "labels[]=status:done",
    ]);
    expect(updated.labels.map((label) => label.name)).toEqual(["bug", "status:done"]);
  });

  it("清空全部标签时用不带值的 labels[] 发送空数组", async () => {
    mockRunGhApi
      .mockResolvedValueOnce({
        ...rawIssue,
        labels: [{ name: "status:todo", color: "111111", description: null }],
      })
      .mockResolvedValueOnce({ ...rawIssue, labels: [] });

    await patchIssue("o/r", TEST_ENV, 12, { removeLabels: ["status:todo"] });

    expect(mockRunGhApi).toHaveBeenNthCalledWith(2, TEST_ENV, [
      "repos/o/r/issues/12",
      "--method",
      "PATCH",
      "-f",
      "labels[]",
    ]);
  });

  it("只改状态时只发一次 PATCH", async () => {
    mockRunGhApi.mockResolvedValueOnce({ ...rawIssue, state: "open", closed_at: null });

    await patchIssue("o/r", TEST_ENV, 12, { state: "open" });

    expect(mockRunGhApi).toHaveBeenCalledTimes(1);
    expect(mockRunGhApi).toHaveBeenCalledWith(TEST_ENV, [
      "repos/o/r/issues/12",
      "--method",
      "PATCH",
      "-f",
      "state=open",
    ]);
  });
});


describe("getStatus", () => {
  beforeEach(() => {
    mockRunGhApi.mockReset();
    mockExecInEnvironment.mockReset();
  });

  it("登录成功时返回账号与 scopes", async () => {
    mockRunGhApi.mockResolvedValueOnce({ login: "alice" });
    mockExecInEnvironment.mockResolvedValueOnce({
      stdout: "Token scopes: 'repo', 'read:org'",
      stderr: "",
    });

    const status = await getStatus("o/r", TEST_ENV);

    expect(status).toEqual({
      authenticated: true,
      login: "alice",
      scopes: ["repo", "read:org"],
      repo: "o/r",
    });
  });

  it("401 时返回未认证而不是抛错", async () => {
    mockRunGhApi.mockRejectedValueOnce(new GitHubError("未登录", 401));

    const status = await getStatus("o/r", TEST_ENV);

    expect(status).toEqual({ authenticated: false, login: null, scopes: [], repo: "o/r" });
  });

  it("其它错误继续抛出，避免把配额或网络问题误报成未登录", async () => {
    mockRunGhApi.mockRejectedValueOnce(new GitHubError("配额用尽", 429));

    await expect(getStatus("o/r", TEST_ENV)).rejects.toMatchObject({ statusCode: 429 });
  });

  it("scopes 读不到时回退成空数组", async () => {
    mockRunGhApi.mockResolvedValueOnce({ login: "alice" });
    mockExecInEnvironment.mockRejectedValueOnce(new Error("gh auth status 失败"));

    const status = await getStatus("o/r", TEST_ENV);

    expect(status.authenticated).toBe(true);
    expect(status.scopes).toEqual([]);
  });
});
