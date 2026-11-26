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

  it("识别无写入权限并返回 403 中文提示", () => {
    const error = mapGhError("gh: Must have admin rights to Repository. (HTTP 403)");
    expect(error.statusCode).toBe(403);
    expect(error.message).toBe("没有权限修改该仓库的 issue，请确认 gh 账号对该仓库有写入权限");
  });

  it("识别 422 校验失败并返回中文提示", () => {
    const error = mapGhError("Validation Failed (HTTP 422)");
    expect(error.statusCode).toBe(422);
    expect(error.message).toBe(
      "GitHub 拒绝了这次修改（可能是目标标签不存在），请检查仓库标签",
    );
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

  it("识别超时并返回 504 中文提示", () => {
    const error = mapGhError("", "ETIMEDOUT");
    expect(error.statusCode).toBe(504);
    expect(error.message).toBe("GitHub 请求超时，请稍后重试");
  });

  it("其它错误返回 502 并带中文前缀", () => {
    const error = mapGhError("boom");
    expect(error.statusCode).toBe(502);
    expect(error.message).toBe("调用 GitHub 失败：boom");
  });
});
