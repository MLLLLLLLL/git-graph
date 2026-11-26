import { describe, expect, it } from "vitest";
import { GitHubError, mapGhError } from "./githubCli";

describe("mapGhError", () => {
  it("识别 rate limit 并返回 429", () => {
    const error = mapGhError("API rate limit exceeded for user ID 1");
    expect(error).toBeInstanceOf(GitHubError);
    expect(error.statusCode).toBe(429);
  });

  it("识别 scope 不足并返回 403", () => {
    const error = mapGhError("Your token has not been granted the required scopes: ['read:project']");
    expect(error.statusCode).toBe(403);
  });

  it("识别认证失败并返回 401", () => {
    const error = mapGhError("Bad credentials (HTTP 401)");
    expect(error.statusCode).toBe(401);
  });

  it("识别仓库不存在并返回 404", () => {
    const error = mapGhError("Could not resolve to a Repository with the name 'a/b'");
    expect(error.statusCode).toBe(404);
  });

  it("识别命令不存在并返回 500", () => {
    const error = mapGhError("", "ENOENT");
    expect(error.statusCode).toBe(500);
    expect(error.message).toContain("gh");
  });

  it("其它错误返回 502 并保留原文", () => {
    const error = mapGhError("boom");
    expect(error.statusCode).toBe(502);
    expect(error.message).toBe("boom");
  });
});
