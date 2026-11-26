import { describe, expect, it } from "vitest";
import { parseGitHubRemote } from "./githubRepo";

describe("parseGitHubRemote", () => {
  it("解析 SSH 简写", () => {
    expect(parseGitHubRemote("git@github.com:zai-org/ZCode.git")).toEqual({
      owner: "zai-org",
      repo: "ZCode",
    });
  });

  it("解析 ssh:// 形式", () => {
    expect(parseGitHubRemote("ssh://git@github.com/zai-org/ZCode.git")).toEqual({
      owner: "zai-org",
      repo: "ZCode",
    });
  });

  it("解析 https 形式", () => {
    expect(parseGitHubRemote("https://github.com/zai-org/ZCode")).toEqual({
      owner: "zai-org",
      repo: "ZCode",
    });
  });

  it("解析带 .git 的 https 形式", () => {
    expect(parseGitHubRemote("https://github.com/zai-org/ZCode.git")).toEqual({
      owner: "zai-org",
      repo: "ZCode",
    });
  });

  it("解析带尾斜杠的 https 形式", () => {
    expect(parseGitHubRemote("https://github.com/zai-org/ZCode.git/")).toEqual({
      owner: "zai-org",
      repo: "ZCode",
    });
  });

  it("非 GitHub 主机返回 null", () => {
    expect(parseGitHubRemote("https://gitlab.com/a/b.git")).toBeNull();
  });

  it("空字符串返回 null", () => {
    expect(parseGitHubRemote("")).toBeNull();
  });
});
