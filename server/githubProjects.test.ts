import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./githubCli", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./githubCli")>();
  return { ...actual, runGhApi: vi.fn(), runGhGraphql: vi.fn() };
});

import { runGhApi, runGhGraphql } from "./githubCli";
import type { Environment } from "./executor";
import { getProjectBoard, listProjects, updateProjectIssueStatus } from "./githubProjects";

const mockRunGhApi = vi.mocked(runGhApi);
const mockRunGhGraphql = vi.mocked(runGhGraphql);
const TEST_ENV: Environment = { id: "local", kind: "local", label: "本机" };

function boardResponse() {
  return {
    node: {
      id: "PROJECT",
      title: "跨仓库项目",
      fields: {
        nodes: [
          {
            id: "FIELD",
            name: "Status",
            options: [{ id: "TODO", name: "Todo", color: null }],
          },
        ],
      },
      items: {
        nodes: [
          {
            id: "CURRENT-REPO-ITEM",
            content: { number: 1, repository: { nameWithOwner: "o/r" } },
            fieldValues: { nodes: [{ optionId: "TODO", field: { id: "FIELD" } }] },
          },
          {
            id: "OTHER-REPO-ITEM",
            content: { number: 1, repository: { nameWithOwner: "other/repo" } },
            fieldValues: { nodes: [{ optionId: "DONE", field: { id: "FIELD" } }] },
          },
        ],
        pageInfo: { hasNextPage: false as boolean, endCursor: null as string | null },
      },
    },
  };
}

describe("Projects 多仓库条目", () => {
  beforeEach(() => {
    mockRunGhApi.mockReset();
    mockRunGhGraphql.mockReset();
  });

  it("只保留当前仓库的同编号 issue", async () => {
    mockRunGhGraphql.mockResolvedValueOnce(boardResponse());

    const board = await getProjectBoard(TEST_ENV, "PROJECT", "o/r");

    expect(board.items).toEqual({
      1: { itemId: "CURRENT-REPO-ITEM", optionId: "TODO" },
    });
    expect(mockRunGhGraphql).toHaveBeenCalledWith(
      TEST_ENV,
      expect.stringContaining("repository { nameWithOwner }"),
      { id: "PROJECT" },
    );
  });

  it("更新时使用当前仓库的 itemId", async () => {
    mockRunGhGraphql
      .mockResolvedValueOnce(boardResponse())
      .mockResolvedValueOnce({ updateProjectV2ItemFieldValue: { projectV2Item: { id: "CURRENT-REPO-ITEM" } } });

    await expect(
      updateProjectIssueStatus({
        repo: "o/r",
        env: TEST_ENV,
        projectId: "PROJECT",
        issueNumber: 1,
        fieldId: "FIELD",
        optionId: "DONE",
      }),
    ).resolves.toBe("CURRENT-REPO-ITEM");

    expect(mockRunGhApi).not.toHaveBeenCalled();
    expect(mockRunGhGraphql).toHaveBeenLastCalledWith(
      TEST_ENV,
      expect.stringContaining("updateProjectV2ItemFieldValue"),
      {
        projectId: "PROJECT",
        itemId: "CURRENT-REPO-ITEM",
        fieldId: "FIELD",
        optionId: "DONE",
      },
    );
  });
});


describe("Projects 分页", () => {
  beforeEach(() => {
    mockRunGhApi.mockReset();
    mockRunGhGraphql.mockReset();
  });

  it("读取仓库与 owner 的全部项目并按 id 去重", async () => {
    const first = { id: "P1", number: 1, title: "项目一" };
    const second = { id: "P2", number: 2, title: "项目二" };
    const third = { id: "P3", number: 3, title: "项目三" };
    mockRunGhGraphql
      .mockResolvedValueOnce({
        repository: {
          projectsV2: {
            nodes: [first],
            pageInfo: { hasNextPage: true, endCursor: "REPO-CURSOR" },
          },
        },
      })
      .mockResolvedValueOnce({
        repository: {
          projectsV2: {
            nodes: [second],
            pageInfo: { hasNextPage: false, endCursor: null },
          },
        },
      })
      .mockResolvedValueOnce({
        repository: {
          owner: {
            projectsV2: {
              nodes: [second, third],
              pageInfo: { hasNextPage: false, endCursor: null },
            },
          },
        },
      });

    await expect(listProjects("o/r", TEST_ENV)).resolves.toEqual([first, second, third]);
    expect(mockRunGhGraphql).toHaveBeenNthCalledWith(
      2,
      TEST_ENV,
      expect.stringContaining("projectsV2(first: 20, after: $cursor)"),
      { owner: "o", repo: "r", cursor: "REPO-CURSOR" },
    );
  });

  it("读取全部项目条目页", async () => {
    const first = boardResponse();
    first.node.items.pageInfo = { hasNextPage: true, endCursor: "ITEM-CURSOR" };
    const second = boardResponse();
    second.node.items.nodes = [
      {
        id: "SECOND-PAGE-ITEM",
        content: { number: 2, repository: { nameWithOwner: "o/r" } },
        fieldValues: { nodes: [{ optionId: "TODO", field: { id: "FIELD" } }] },
      },
    ];
    mockRunGhGraphql.mockResolvedValueOnce(first).mockResolvedValueOnce(second);

    const board = await getProjectBoard(TEST_ENV, "PROJECT", "o/r");

    expect(Object.keys(board.items).sort()).toEqual(["1", "2"]);
    expect(mockRunGhGraphql).toHaveBeenLastCalledWith(TEST_ENV, expect.stringContaining("after: $cursor"), {
      id: "PROJECT",
      cursor: "ITEM-CURSOR",
    });
  });
});
