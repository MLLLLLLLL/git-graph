import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./githubCli", () => ({ runGhApi: vi.fn() }));

import type { Environment } from "./executor";
import { runGhApi } from "./githubCli";
import { listAllPages } from "./githubPagination";

const mockRunGhApi = vi.mocked(runGhApi);
const TEST_ENV: Environment = { id: "local", kind: "local", label: "本机" };

describe("GitHub REST 分页", () => {
  beforeEach(() => {
    mockRunGhApi.mockReset();
  });

  it("持续请求到最后一页并保留全部条目", async () => {
    mockRunGhApi
      .mockResolvedValueOnce(Array.from({ length: 100 }, (_, index) => index + 1))
      .mockResolvedValueOnce([101]);

    await expect(listAllPages<number>(TEST_ENV, "repos/o/r/labels")).resolves.toHaveLength(101);

    expect(mockRunGhApi).toHaveBeenNthCalledWith(1, TEST_ENV, [
      "repos/o/r/labels?per_page=100&page=1",
    ]);
    expect(mockRunGhApi).toHaveBeenNthCalledWith(2, TEST_ENV, [
      "repos/o/r/labels?per_page=100&page=2",
    ]);
  });

  it("已有查询参数时正确追加分页参数", async () => {
    mockRunGhApi.mockResolvedValueOnce([]);

    await listAllPages(TEST_ENV, "repos/o/r/milestones?state=all");

    expect(mockRunGhApi).toHaveBeenCalledWith(TEST_ENV, [
      "repos/o/r/milestones?state=all&per_page=100&page=1",
    ]);
  });
});
