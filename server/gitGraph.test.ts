import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./executor", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./executor")>();
  return { ...actual, runInEnvironment: vi.fn() };
});

import type { Environment } from "./executor";
import { runInEnvironment } from "./executor";
import { getCommitGraph } from "./gitGraph";

const mockRunInEnvironment = vi.mocked(runInEnvironment);
const TEST_ENV: Environment = { id: "local", kind: "local", label: "本机" };

describe("Git ref 解析", () => {
  beforeEach(() => {
    mockRunInEnvironment.mockReset();
  });

  it("保留分支名中的逗号", async () => {
    mockRunInEnvironment.mockImplementation(async (_env, _command, args) => {
      if (args.includes("rev-parse")) {
        return { stdout: "/repo\n", stderr: "" };
      }
      return {
        stdout:
          "abc\x00\x00Alice\x001600000000\x00subject\x00HEAD -> main, refs/heads/topic,review\x1e",
        stderr: "",
      };
    });

    const result = await getCommitGraph("/repo", TEST_ENV, 10, 0);

    expect(result.commits[0]?.refs).toEqual([
      { name: "HEAD", kind: "head" },
      { name: "main", kind: "branch" },
      { name: "topic,review", kind: "branch" },
    ]);
  });
});
