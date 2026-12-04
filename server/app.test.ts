import { request as requestHttp, type Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import app from "./app";

let server: Server;
let baseUrl = "";

beforeAll(async () => {
  await new Promise<void>((resolve) => {
    server = app.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      baseUrl = `http://127.0.0.1:${port}`;
      resolve();
    });
  });
});

afterAll(async () => {
  await new Promise<void>((resolve) => {
    server.close(() => resolve());
  });
});

function get(path: string) {
  return fetch(`${baseUrl}${path}`);
}

function send(path: string, method: string, body: unknown) {
  return fetch(`${baseUrl}${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function getStatusWithHost(host: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const target = new URL(baseUrl);
    const request = requestHttp(
      {
        hostname: target.hostname,
        port: target.port,
        path: "/api/environments",
        headers: { Host: host },
      },
      (response) => {
        response.resume();
        response.on("end", () => resolve(response.statusCode ?? 0));
      },
    );
    request.on("error", reject);
    request.end();
  });
}

describe("本地请求边界", () => {
  it("拒绝非本机 Host", async () => {
    await expect(getStatusWithHost("attacker.example")).resolves.toBe(403);
  });

  it("拒绝跨站 Origin", async () => {
    const response = await fetch(`${baseUrl}/api/environments`, {
      headers: { Origin: "https://attacker.example" },
    });
    expect(response.status).toBe(403);
  });

  it("允许本机 Vite 开发服务器 Origin", async () => {
    const response = await fetch(`${baseUrl}/api/github/issues`, {
      headers: { Origin: "http://localhost:5173" },
    });
    expect(response.status).toBe(400);
  });
});

describe("路由参数校验", () => {
  it("issues 缺 repo 时返回 400", async () => {
    const response = await get("/api/github/issues");
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: expect.stringContaining("owner/repo"),
    });
  });

  it("repo 格式不对时返回 400", async () => {
    const response = await get("/api/github/issues?repo=not-a-repo");
    expect(response.status).toBe(400);
  });

  it("未知环境返回 400", async () => {
    const response = await get("/api/git-graph?env=ssh:nope&path=/tmp");
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: expect.stringContaining("未知的环境"),
    });
  });

  it("PATCH 编号不合法时返回 400", async () => {
    const response = await send("/api/github/issues/abc?repo=o/r", "PATCH", {});
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: "issue 编号不合法" });
  });

  it("PATCH body 的 labels 不是数组时返回 400", async () => {
    const response = await send("/api/github/issues/1?repo=o/r", "PATCH", { addLabels: "bug" });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: "请求体不合法" });
  });

  it("PATCH body 的 state 不是合法值时报 400", async () => {
    const response = await send("/api/github/issues/1?repo=o/r", "PATCH", { state: "OPEN" });
    expect(response.status).toBe(400);
  });

  it("POST 缺 title 时返回 400", async () => {
    const response = await send("/api/github/issues?repo=o/r", "POST", { body: "只有正文" });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: expect.stringContaining("标题") });
  });

  it("新建标签时颜色不合法返回 400", async () => {
    const response = await send("/api/github/labels?repo=o/r", "POST", {
      name: "脏数据",
      color: "red",
    });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: expect.stringContaining("6 位十六进制"),
    });
  });

  it("repo-info 缺 path 时返回 400", async () => {
    const response = await get("/api/repo-info");
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: expect.stringContaining("仓库路径") });
  });
});
