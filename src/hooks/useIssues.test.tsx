// @vitest-environment jsdom

import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../apiGithub", () => ({
  fetchIssues: vi.fn(),
  fetchGitHubStatus: vi.fn(),
}));

import { fetchGitHubStatus, fetchIssues } from "../apiGithub";
import { applyPatchLocally } from "../board/optimistic";
import type { GhIssue, GhIssuePage } from "../typesGithub";
import { useIssues } from "./useIssues";

const mockFetchIssues = vi.mocked(fetchIssues);
const mockFetchGitHubStatus = vi.mocked(fetchGitHubStatus);

function makeIssue(number: number): GhIssue {
  return {
    number,
    nodeId: `I_${number}`,
    title: `issue ${number}`,
    state: "open",
    stateReason: null,
    createdAt: "2026-11-01T00:00:00Z",
    updatedAt: "2026-11-01T00:00:00Z",
    closedAt: null,
    url: `https://example.com/issues/${number}`,
    body: "",
    author: "alice",
    labels: [],
    milestone: null,
    commentCount: 0,
  };
}

function page(issues: GhIssue[], nextPage: number | null = null): GhIssuePage {
  return { issues, nextPage, hasMore: nextPage !== null };
}

describe("useIssues 请求状态", () => {
  beforeEach(() => {
    mockFetchIssues.mockReset();
    mockFetchGitHubStatus.mockReset();
    mockFetchGitHubStatus.mockResolvedValue({
      authenticated: true,
      login: "alice",
      scopes: [],
      repo: "o/r",
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("加载更多期间切换仓库会解除旧分页加载状态", async () => {
    let resolveOldPage!: (value: GhIssuePage) => void;
    const oldPage = new Promise<GhIssuePage>((resolve) => {
      resolveOldPage = resolve;
    });
    mockFetchIssues.mockImplementation((repo, _env, pageNumber = 1) => {
      if (repo === "o/r" && pageNumber === 1) {
        return Promise.resolve(page([makeIssue(1)], 2));
      }
      if (repo === "o/r" && pageNumber === 2) {
        return oldPage;
      }
      if (repo === "other/r" && pageNumber === 1) {
        return Promise.resolve(page([makeIssue(2)]));
      }
      return Promise.reject(new Error(`意外请求：${repo} page ${pageNumber}`));
    });

    const { result, rerender } = renderHook(({ repo }) => useIssues(repo, "local"), {
      initialProps: { repo: "o/r" },
    });
    await waitFor(() => expect(result.current.issues.map((issue) => issue.number)).toEqual([1]));

    act(() => {
      void result.current.loadMore();
    });
    await waitFor(() => expect(result.current.loadingMore).toBe(true));

    rerender({ repo: "other/r" });
    await waitFor(() => expect(result.current.issues.map((issue) => issue.number)).toEqual([2]));
    expect(result.current.loadingMore).toBe(false);

    await act(async () => {
      resolveOldPage(page([makeIssue(3)]));
      await oldPage;
    });
    expect(result.current.issues.map((issue) => issue.number)).toEqual([2]);
    expect(result.current.loadingMore).toBe(false);
  });

  it("加载更多保留对已有 issue 的乐观更新", async () => {
    mockFetchIssues.mockImplementation((_repo, _env, pageNumber = 1) => {
      return Promise.resolve(
        pageNumber === 1 ? page([makeIssue(1)], 2) : page([makeIssue(2)]),
      );
    });

    const { result } = renderHook(() => useIssues("o/r", "local"));
    await waitFor(() => expect(result.current.issues).toHaveLength(1));

    act(() => {
      result.current.updateIssues((current) => applyPatchLocally(current, 1, { state: "closed" }));
    });
    expect(result.current.issues[0]?.state).toBe("closed");

    await act(async () => {
      await result.current.loadMore();
    });
    expect(result.current.issues.map((issue) => issue.number)).toEqual([1, 2]);
    expect(result.current.issues[0]?.state).toBe("closed");
  });
});
