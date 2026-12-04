# GitHub Issue 看板 · 第一阶段实施计划（S1 + S2）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让图谱工具接入 GitHub issue，以看板形式展示，并支持拖拽改状态和新建 issue。

**Architecture:** 后端新增 gh CLI 封装层，把 GitHub REST 结果归一化成共享类型；前端新增 issue 数据 hook 与看板组件，状态源通过策略接口抽象，拖拽用原生 HTML5 事件 + 乐观更新。

**Tech Stack:** React 19、TypeScript 5/7（strict + verbatimModuleSyntax）、Express 5、Vite、vitest（本计划新增，仅用于纯函数测试）、gh CLI。

**对应规格:** `docs/superpowers/specs/2026-11-26-github-issue-board-design.md` 的 S1（第 5 节）与 S2（第 6 节）。

## Global Constraints

- TypeScript 严格模式，`verbatimModuleSyntax: true`，类型导入必须写 `import type`
- 不新增运行时依赖（express / react / react-dom 之外一个都不加）；唯一新增的是 devDependency `vitest`
- 所有新的 POST/PATCH 路由必须注册在 `server/index.ts` 的 `dist` 静态兜底 **之前**，且先执行 `app.use(express.json())`
- 前端样式只使用 `src/styles.css` 里已定义的 CSS 变量，BEM 类名，不引入 CSS 框架
- 界面文案一律中文
- 每个任务的最后一步都要提交一次，commit 信息用 `feat:` / `test:` / `chore:` 前缀
- issue 列表必须过滤掉带 `pull_request` 字段的条目

---

### Task 1: 引入 vitest 测试环境

**Files:**
- Modify: `package.json`
- Create: `vitest.config.ts`
- Create: `src/board/statusStrategy.test.ts`（占位测试，Task 9 会重写）

**Interfaces:**
- Consumes: 无
- Produces: `npm test` 可运行 vitest；后续任务的测试文件都放在被测文件同级，命名 `*.test.ts`

- [ ] **Step 1: 安装 vitest**

```bash
cd "E:/Projects/git图谱" && npm i -D vitest
```

- [ ] **Step 2: 添加测试脚本**

修改 `package.json` 的 `scripts`，加入一行：

```json
"test": "vitest run",
"test:watch": "vitest"
```

- [ ] **Step 3: 创建 vitest 配置**

`vitest.config.ts`：

```ts
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "server/**/*.test.ts"],
  },
});
```

- [ ] **Step 4: 写一个占位测试验证环境**

`src/board/statusStrategy.test.ts`：

```ts
import { describe, expect, it } from "vitest";

describe("vitest 环境", () => {
  it("能跑通断言", () => {
    expect(1 + 1).toBe(2);
  });
});
```

- [ ] **Step 5: 运行测试**

Run: `npm test`
Expected: 输出 `1 passed`，退出码 0

- [ ] **Step 6: 提交**

```bash
git add package.json package-lock.json vitest.config.ts src/board/statusStrategy.test.ts
git commit -m "chore: 引入 vitest 测试环境"
```

---

### Task 2: 仓库地址解析（纯函数）

**Files:**
- Create: `server/githubRepo.ts`
- Test: `server/githubRepo.test.ts`

**Interfaces:**
- Consumes: 无
- Produces:
  - `interface ParsedRepo { owner: string; repo: string }`
  - `function parseGitHubRemote(url: string): ParsedRepo | null`
  - `function resolveRepoFromRemote(remoteUrl: string): ParsedRepo`（解析失败抛 `GitHubError`，Task 3 定义）

- [ ] **Step 1: 写失败的测试**

`server/githubRepo.test.ts`：

```ts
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

  it("非 GitHub 主机返回 null", () => {
    expect(parseGitHubRemote("https://gitlab.com/a/b.git")).toBeNull();
  });

  it("空字符串返回 null", () => {
    expect(parseGitHubRemote("")).toBeNull();
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run server/githubRepo.test.ts`
Expected: FAIL，报错 `Failed to resolve import "./githubRepo"`

- [ ] **Step 3: 实现解析函数**

`server/githubRepo.ts`：

```ts
export interface ParsedRepo {
  owner: string;
  repo: string;
}

function stripRepo(value: string): string {
  return value.replace(/\.git$/, "").replace(/\/+$/, "");
}

export function parseGitHubRemote(url: string): ParsedRepo | null {
  const trimmed = url.trim();
  if (!trimmed) {
    return null;
  }

  const sshShort = /^git@github\.com:([^/]+)\/(.+)$/.exec(trimmed);
  if (sshShort) {
    return { owner: sshShort[1]!, repo: stripRepo(sshShort[2]!) };
  }

  const sshUrl = /^ssh:\/\/git@github\.com\/([^/]+)\/(.+)$/.exec(trimmed);
  if (sshUrl) {
    return { owner: sshUrl[1]!, repo: stripRepo(sshUrl[2]!) };
  }

  const https = /^https?:\/\/github\.com\/([^/]+)\/(.+)$/.exec(trimmed);
  if (https) {
    return { owner: https[1]!, repo: stripRepo(https[2]!) };
  }

  return null;
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run server/githubRepo.test.ts`
Expected: 6 passed

- [ ] **Step 5: 提交**

```bash
git add server/githubRepo.ts server/githubRepo.test.ts
git commit -m "feat: 解析 GitHub remote 地址"
```

---

### Task 3: gh CLI 调用层

**Files:**
- Create: `server/githubCli.ts`
- Test: `server/githubCli.test.ts`

**Interfaces:**
- Consumes: 无
- Produces:
  - `class GitHubError extends Error { constructor(message: string, statusCode: number) }`
  - `function mapGhError(stderr: string, code?: string): GitHubError`
  - `async function runGhApi<T>(args: string[]): Promise<T>`
  - `async function runGhText(args: string[]): Promise<string>`

- [ ] **Step 1: 写失败的测试**

`server/githubCli.test.ts`：

```ts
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
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run server/githubCli.test.ts`
Expected: FAIL，`Failed to resolve import "./githubCli"`

- [ ] **Step 3: 实现调用层**

`server/githubCli.ts`：

```ts
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export class GitHubError extends Error {
  constructor(
    message: string,
    readonly statusCode: number,
  ) {
    super(message);
    this.name = "GitHubError";
  }
}

export function mapGhError(stderr: string, code?: string): GitHubError {
  if (code === "ENOENT") {
    return new GitHubError("gh 命令不可用，请先安装 GitHub CLI 并执行 gh auth login", 500);
  }

  const lower = stderr.toLowerCase();
  if (lower.includes("rate limit")) {
    return new GitHubError("GitHub API 配额已用尽，请稍后重试", 429);
  }
  if (lower.includes("required scopes") || lower.includes("insufficient_scopes")) {
    return new GitHubError("token 权限不足，请检查 gh 的 scopes", 403);
  }
  if (
    lower.includes("could not resolve to a repository") ||
    lower.includes("not found") ||
    lower.includes("http 404")
  ) {
    return new GitHubError("仓库不存在或无权访问", 404);
  }

  return new GitHubError(stderr.trim() || "调用 GitHub 失败", 502);
}

function buildEnv(): NodeJS.ProcessEnv {
  if (process.env.GITHUB_TOKEN) {
    return { ...process.env, GH_TOKEN: process.env.GITHUB_TOKEN };
  }
  return process.env;
}

function readStderr(error: unknown): string {
  if (error && typeof error === "object" && "stderr" in error) {
    const value = (error as { stderr?: unknown }).stderr;
    if (typeof value === "string" && value.trim()) {
      return value;
    }
  }
  return error instanceof Error ? error.message : String(error);
}

function readCode(error: unknown): string | undefined {
  if (error && typeof error === "object" && "code" in error) {
    const value = (error as { code?: unknown }).code;
    if (typeof value === "string") {
      return value;
    }
  }
  return undefined;
}

async function run(args: string[]): Promise<string> {
  try {
    const { stdout } = await execFileAsync("gh", args, {
      env: buildEnv(),
      timeout: 20_000,
      maxBuffer: 8 * 1024 * 1024,
      windowsHide: true,
      encoding: "utf8",
    });
    return stdout;
  } catch (error) {
    throw mapGhError(readStderr(error), readCode(error));
  }
}

export async function runGhApi<T>(args: string[]): Promise<T> {
  const stdout = await run(["api", ...args]);
  return JSON.parse(stdout) as T;
}

export async function runGhText(args: string[]): Promise<string> {
  return run(["api", ...args]);
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run server/githubCli.test.ts`
Expected: 5 passed

- [ ] **Step 5: 手动验证真实调用**

Run: `npx tsx -e "import('./server/githubCli.ts').then(async m => { const r = await m.runGhApi<any>(['repos/microsoft/vscode/issues?per_page=1']); console.log(r[0].number); })"`
Expected: 打印一个数字（issue 编号），说明 gh 调用可用

- [ ] **Step 6: 提交**

```bash
git add server/githubCli.ts server/githubCli.test.ts
git commit -m "feat: 封装 gh CLI 调用与错误映射"
```

---

### Task 4: 共享类型与 issue 归一化

**Files:**
- Create: `src/typesGithub.ts`
- Create: `server/githubIssues.ts`
- Test: `server/githubIssues.test.ts`

**Interfaces:**
- Consumes: `runGhApi`（Task 3）
- Produces:
  - 类型：`GhLabel`、`GhMilestone`、`GhIssue`、`GitHubStatus`（定义见 `src/typesGithub.ts`）
  - `function normalizeIssue(raw: RawIssue): GhIssue`
  - `async function listIssues(repo: string, page: number, perPage: number): Promise<{ issues: GhIssue[]; hasMore: boolean }>`
  - `async function getStatus(repo: string): Promise<GitHubStatus>`

- [ ] **Step 1: 定义共享类型**

`src/typesGithub.ts`：

```ts
export type GitHubIssueState = "open" | "closed";

export interface GhLabel {
  name: string;
  color: string;
  description: string | null;
}

export interface GhMilestone {
  number: number;
  title: string;
  state: GitHubIssueState;
  dueOn: string | null;
  description: string | null;
}

export interface GhIssue {
  number: number;
  nodeId: string;
  title: string;
  state: GitHubIssueState;
  stateReason: string | null;
  createdAt: string;
  updatedAt: string;
  closedAt: string | null;
  url: string;
  body: string;
  author: string | null;
  labels: GhLabel[];
  milestone: GhMilestone | null;
  commentCount: number;
}

export interface GitHubStatus {
  authenticated: boolean;
  login: string | null;
  scopes: string[];
  repo: string | null;
}

export interface GhIssuePage {
  issues: GhIssue[];
  hasMore: boolean;
}

export interface IssuePatch {
  state?: "open" | "closed";
  addLabels?: string[];
  removeLabels?: string[];
}
```

- [ ] **Step 2: 写失败的测试**

`server/githubIssues.test.ts`：

```ts
import { describe, expect, it } from "vitest";
import { normalizeIssue } from "./githubIssues";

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
```

- [ ] **Step 3: 运行测试确认失败**

Run: `npx vitest run server/githubIssues.test.ts`
Expected: FAIL，`Failed to resolve import "./githubIssues"`

- [ ] **Step 4: 实现归一化与列表**

`server/githubIssues.ts`：

```ts
import type { GhIssue, GhIssuePage, GhLabel, GhMilestone, GitHubStatus } from "../src/typesGithub";
import { runGhApi } from "./githubCli";
import { GitHubError } from "./githubCli";

export interface RawIssue {
  number: number;
  node_id: string;
  title: string;
  state: "open" | "closed";
  state_reason: string | null;
  created_at: string;
  updated_at: string;
  closed_at: string | null;
  html_url: string;
  body: string | null;
  user: { login: string } | null;
  labels: Array<{ name: string; color: string; description: string | null }>;
  milestone: {
    number: number;
    title: string;
    state: "open" | "closed";
    due_on: string | null;
    description: string | null;
  } | null;
  comments: number;
  pull_request?: unknown;
}

function normalizeLabel(raw: { name: string; color: string; description: string | null }): GhLabel {
  return { name: raw.name, color: raw.color, description: raw.description };
}

function normalizeMilestone(raw: NonNullable<RawIssue["milestone"]>): GhMilestone {
  return {
    number: raw.number,
    title: raw.title,
    state: raw.state,
    dueOn: raw.due_on,
    description: raw.description,
  };
}

export function normalizeIssue(raw: RawIssue): GhIssue {
  return {
    number: raw.number,
    nodeId: raw.node_id,
    title: raw.title,
    state: raw.state,
    stateReason: raw.state_reason,
    createdAt: raw.created_at,
    updatedAt: raw.updated_at,
    closedAt: raw.closed_at,
    url: raw.html_url,
    body: raw.body ?? "",
    author: raw.user?.login ?? null,
    labels: raw.labels.map(normalizeLabel),
    milestone: raw.milestone ? normalizeMilestone(raw.milestone) : null,
    commentCount: raw.comments,
  };
}

export async function listIssues(
  repo: string,
  page: number,
  perPage: number,
): Promise<GhIssuePage> {
  const raw = await runGhApi<RawIssue[]>([
    `repos/${repo}/issues?state=all&per_page=${perPage}&page=${page}`,
  ]);
  const visible = raw.filter((item) => !item.pull_request);
  return {
    issues: visible.map(normalizeIssue),
    hasMore: raw.length === perPage,
  };
}

export async function getStatus(repo: string | null): Promise<GitHubStatus> {
  try {
    const user = await runGhApi<{ login: string }>(["user"]);
    const scopes = await readScopes();
    return { authenticated: true, login: user.login, scopes, repo };
  } catch (error) {
    if (error instanceof GitHubError) {
      return { authenticated: false, login: null, scopes: [], repo };
    }
    throw error;
  }
}

async function readScopes(): Promise<string[]> {
  try {
    const { stdout } = await execFileAsync("gh", ["auth", "status"], { encoding: "utf8" });
    return parseScopes(stdout);
  } catch (error) {
    const stderr = (error as { stderr?: string }).stderr ?? "";
    return parseScopes(stderr);
  }
}

function parseScopes(text: string): string[] {
  const match = /Token scopes:(.+)/i.exec(text);
  if (!match) {
    return [];
  }
  return match[1]!
    .split(",")
    .map((scope) => scope.trim().replace(/^'|'$/g, "").replace(/"/g, ""))
    .filter(Boolean);
}
```

同时在 `server/githubIssues.ts` 顶部补上静态导入，供 `readScopes` 使用：

```ts
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
```

- [ ] **Step 5: 运行测试确认通过**

Run: `npx vitest run server/githubIssues.test.ts`
Expected: 5 passed

- [ ] **Step 6: 提交**

```bash
git add src/typesGithub.ts server/githubIssues.ts server/githubIssues.test.ts
git commit -m "feat: 归一化 GitHub issue 数据"
```

---

### Task 5: 注册 issue 相关路由

**Files:**
- Modify: `server/index.ts`

**Interfaces:**
- Consumes: `listIssues`、`getStatus`（Task 4），`GitHubError`（Task 3）
- Produces:
  - `GET /api/github/status?repo=`
  - `GET /api/github/issues?repo=&page=&perPage=`
  - 一个可复用的 `resolveRepoParam(req)` 辅助函数

- [ ] **Step 1: 在 index.ts 顶部加导入与 json 中间件**

在 `server/index.ts` 的现有 import 之后加：

```ts
import { GitHubError } from "./githubCli";
import { getStatus, listIssues } from "./githubIssues";
```

在 `const app = express();` 之后立即加：

```ts
app.use(express.json());
```

- [ ] **Step 2: 加辅助函数**

在 `parseNumberParam` 之后加：

```ts
function resolveRepoParam(value: unknown): string {
  const repo = typeof value === "string" ? value.trim() : "";
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) {
    throw new GitHubError("请提供正确的仓库，格式为 owner/repo", 400);
  }
  return repo;
}

function respondGitHubError(res: express.Response, error: unknown) {
  if (error instanceof GitHubError) {
    res.status(error.statusCode).json({ error: error.message });
    return;
  }
  res.status(500).json({ error: error instanceof Error ? error.message : String(error) });
}
```

- [ ] **Step 3: 注册两条路由**

放在现有 `/api/git-graph` 路由之后、`const distDir = ...` **之前**：

```ts
app.get("/api/github/status", async (req, res) => {
  const rawRepo = typeof req.query.repo === "string" ? req.query.repo.trim() : "";
  try {
    const status = await getStatus(rawRepo || null);
    res.json(status);
  } catch (error) {
    respondGitHubError(res, error);
  }
});

app.get("/api/github/issues", async (req, res) => {
  try {
    const repo = resolveRepoParam(req.query.repo);
    const page = parseNumberParam(req.query.page) ?? 1;
    const perPage = Math.min(100, Math.max(1, parseNumberParam(req.query.perPage) ?? 100));
    const result = await listIssues(repo, page, perPage);
    res.json(result);
  } catch (error) {
    respondGitHubError(res, error);
  }
});
```

- [ ] **Step 4: 手动验证**

先重启 API（`npm run dev:api` 若已在跑会自动重载），然后运行：

```bash
curl -s "http://127.0.0.1:3001/api/github/issues?repo=microsoft/vscode&perPage=3"
```

Expected: 返回 `{"issues":[...],"hasMore":true}`，且数组里没有 `pull_request` 相关条目，每条都有 `number/nodeId/title/state/labels/milestone/createdAt/closedAt`

```bash
curl -s "http://127.0.0.1:3001/api/github/issues?repo=not-a-repo"
```

Expected: `{"error":"请提供正确的仓库，格式为 owner/repo"}` 且 HTTP 400

- [ ] **Step 5: 提交**

```bash
git add server/index.ts
git commit -m "feat: 注册 GitHub issue 查询路由"
```

---

### Task 6: 前端请求层

**Files:**
- Create: `src/apiGithub.ts`

**Interfaces:**
- Consumes: `GhIssuePage`、`GitHubStatus`（Task 4 的 `src/typesGithub.ts`）
- Produces:
  - `async function fetchGitHubStatus(repo: string): Promise<GitHubStatus>`
  - `async function fetchIssues(repo: string, page?: number, perPage?: number): Promise<GhIssuePage>`

- [ ] **Step 1: 实现请求封装**

`src/apiGithub.ts`：

```ts
import type { GhIssuePage, GitHubStatus } from "./typesGithub";

async function readError(response: Response): Promise<string> {
  const body = (await response.json().catch(() => null)) as { error?: string } | null;
  return body?.error ?? `请求失败（${response.status}）`;
}

export async function fetchGitHubStatus(repo: string): Promise<GitHubStatus> {
  const params = new URLSearchParams();
  if (repo) {
    params.set("repo", repo);
  }
  const response = await fetch(`/api/github/status?${params.toString()}`);
  if (!response.ok) {
    throw new Error(await readError(response));
  }
  return (await response.json()) as GitHubStatus;
}

export async function fetchIssues(
  repo: string,
  page = 1,
  perPage = 100,
): Promise<GhIssuePage> {
  const params = new URLSearchParams({
    repo,
    page: String(page),
    perPage: String(perPage),
  });
  const response = await fetch(`/api/github/issues?${params.toString()}`);
  if (!response.ok) {
    throw new Error(await readError(response));
  }
  return (await response.json()) as GhIssuePage;
}
```

- [ ] **Step 2: 类型检查**

Run: `npx tsc --noEmit`
Expected: 无输出，退出码 0

- [ ] **Step 3: 提交**

```bash
git add src/apiGithub.ts
git commit -m "feat: 添加 GitHub 请求封装"
```

---

### Task 7: issue 数据加载 hook

**Files:**
- Create: `src/hooks/useIssues.ts`

**Interfaces:**
- Consumes: `fetchIssues`、`fetchGitHubStatus`（Task 6）
- Produces:
  ```ts
  interface UseIssuesResult {
    issues: GhIssue[];
    status: GitHubStatus | null;
    loading: boolean;
    error: string | null;
    reload(): Promise<void>;
  }
  function useIssues(repo: string): UseIssuesResult
  ```

- [ ] **Step 1: 实现 hook**

`src/hooks/useIssues.ts`：

```ts
import { useCallback, useEffect, useRef, useState } from "react";
import { fetchGitHubStatus, fetchIssues } from "../apiGithub";
import type { GhIssue, GitHubStatus } from "../typesGithub";

export interface UseIssuesResult {
  issues: GhIssue[];
  status: GitHubStatus | null;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
}

export function useIssues(repo: string): UseIssuesResult {
  const [issues, setIssues] = useState<GhIssue[]>([]);
  const [status, setStatus] = useState<GitHubStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const generationRef = useRef(0);

  const load = useCallback(async () => {
    const generation = ++generationRef.current;

    if (!repo) {
      setIssues([]);
      setStatus(null);
      setError(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const [nextStatus, page] = await Promise.all([
        fetchGitHubStatus(repo),
        fetchIssues(repo),
      ]);
      if (generation !== generationRef.current) {
        return;
      }
      setStatus(nextStatus);
      setIssues(page.issues);
      if (!nextStatus.authenticated) {
        setError("gh 未登录，请先执行 gh auth login");
      }
    } catch (caught) {
      if (generation !== generationRef.current) {
        return;
      }
      setIssues([]);
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      if (generation === generationRef.current) {
        setLoading(false);
      }
    }
  }, [repo]);

  useEffect(() => {
    void load();
    return () => {
      generationRef.current += 1;
    };
  }, [load]);

  return { issues, status, loading, error, reload: load };
}
```

- [ ] **Step 2: 类型检查**

Run: `npx tsc --noEmit`
Expected: 退出码 0

- [ ] **Step 3: 提交**

```bash
git add src/hooks/useIssues.ts
git commit -m "feat: 添加 issue 数据加载 hook"
```

---

### Task 8: 视图切换

**Files:**
- Create: `src/components/ViewSwitcher.tsx`
- Modify: `src/App.tsx`

**Interfaces:**
- Consumes: `useIssues`（Task 7）
- Produces:
  - `type AppView = "graph" | "board"`
  - `function ViewSwitcher(props: { value: AppView; onChange: (next: AppView) => void })`
  - `App` 内新增 state：`view`、`githubRepo`

- [ ] **Step 1: 实现切换组件**

`src/components/ViewSwitcher.tsx`：

```tsx
export type AppView = "graph" | "board";

const OPTIONS: Array<{ id: AppView; label: string }> = [
  { id: "graph", label: "图谱" },
  { id: "board", label: "看板" },
];

export function ViewSwitcher({
  value,
  onChange,
}: {
  value: AppView;
  onChange: (next: AppView) => void;
}) {
  return (
    <div className="view-switcher" role="tablist" aria-label="视图切换">
      {OPTIONS.map((option) => (
        <button
          key={option.id}
          type="button"
          role="tab"
          aria-selected={value === option.id}
          className={`view-switcher__tab${value === option.id ? " view-switcher__tab--active" : ""}`}
          onClick={() => onChange(option.id)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
```

- [ ] **Step 2: 在 App 里接入**

`src/App.tsx` 顶部导入：

```tsx
import { ViewSwitcher, type AppView } from "./components/ViewSwitcher";
import { useIssues } from "./hooks/useIssues";
```

在 `App()` 内、`theme` 状态之后加：

```tsx
const [view, setView] = useState<AppView>("graph");
const [githubRepo, setGithubRepo] = useState("");
const issuesState = useIssues(githubRepo);
```

在 `<header className="app__bar">` 内、`<span className="app__brand">` 之后插入：

```tsx
<ViewSwitcher value={view} onChange={setView} />
```

把 `<main className="app__main">` 的整体内容用条件包起来：`view === "graph"` 时保持原有逻辑，`view === "board"` 时先渲染一个占位（Task 9 替换）：

```tsx
{view === "board" ? (
  <div className="board-placeholder">
    看板视图构建中，仓库：{githubRepo || "未设置"}
  </div>
) : errorMessage ? (
  <div className="app__error">
    <strong>读取失败</strong>
    <p>{errorMessage}</p>
  </div>
) : loading ? (
  <div className="app__loading">正在读取 Git 历史…</div>
) : (
  <GitGraphPane
    commits={commits}
    repoRoot={repoRoot}
    hasMore={hasMore}
    loadingMore={loadingMore}
    refreshing={refreshing}
    selectedCommitHash={selectedCommitHash}
    onSelectCommit={setSelectedCommitHash}
    onLoadMore={loadMore}
    onRefresh={refresh}
  />
)}
```

- [ ] **Step 3: 加最小样式**

`src/styles.css` 追加：

```css
.view-switcher {
  display: inline-flex;
  flex: 0 0 auto;
  gap: 2px;
  padding: 2px;
  border: 1px solid var(--border);
  border-radius: 7px;
  background: var(--panel-alt);
}

.view-switcher__tab {
  padding: 4px 12px;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: var(--text-dim);
  font-family: inherit;
  font-size: 12px;
  cursor: pointer;
}

.view-switcher__tab--active {
  background: var(--selected);
  color: var(--text);
}

.board-placeholder {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-dim);
  font-size: 13px;
}
```

- [ ] **Step 4: 在浏览器验证**

Run: `npm run dev`，打开 http://localhost:5173

Expected:
- 顶栏出现「图谱 / 看板」两个按钮，默认图谱
- 点「看板」显示占位文案，点「图谱」回到原来的提交图
- 主题切换按钮仍然在，深浅色都能正常切换

- [ ] **Step 5: 提交**

```bash
git add src/components/ViewSwitcher.tsx src/App.tsx src/styles.css
git commit -m "feat: 添加图谱与看板视图切换"
```

---

### Task 9: 状态源策略（纯函数）

**Files:**
- Create: `src/board/statusStrategy.ts`
- Rewrite: `src/board/statusStrategy.test.ts`

**Interfaces:**
- Consumes: `GhIssue`（Task 4）
- Produces:
  ```ts
  type StatusSource = { kind: "label"; prefix: string } | { kind: "state" };
  interface BoardColumn { id: string; title: string }
  interface IssuePatch { state?: "open" | "closed"; addLabels?: string[]; removeLabels?: string[] }
  interface StatusStrategy {
    columns: BoardColumn[];
    columnOf(issue: GhIssue): string;
    patchFor(issue: GhIssue, toColumnId: string): IssuePatch;
  }
  function createStatusStrategy(source: StatusSource): StatusStrategy
  ```

- [ ] **Step 1: 写失败的测试**

`src/board/statusStrategy.test.ts`：

```ts
import { describe, expect, it } from "vitest";
import { createStatusStrategy } from "./statusStrategy";
import type { GhIssue } from "../typesGithub";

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

describe("label 策略", () => {
  const strategy = createStatusStrategy({ kind: "label", prefix: "status:" });

  it("固定三列", () => {
    expect(strategy.columns.map((column) => column.id)).toEqual([
      "status:todo",
      "status:in-progress",
      "status:done",
    ]);
  });

  it("按标签归列", () => {
    const issue = makeIssue({ labels: [{ name: "status:in-progress", color: "fff", description: null }] });
    expect(strategy.columnOf(issue)).toBe("status:in-progress");
  });

  it("无匹配标签落到 none 列", () => {
    const issue = makeIssue({ labels: [{ name: "bug", color: "fff", description: null }] });
    expect(strategy.columnOf(issue)).toBe("none");
  });

  it("多个 status 标签时取第一个已知列", () => {
    const issue = makeIssue({
      labels: [
        { name: "status:done", color: "fff", description: null },
        { name: "status:todo", color: "fff", description: null },
      ],
    });
    expect(strategy.columnOf(issue)).toBe("status:done");
  });

  it("移动到目标列时替换其它 status 标签", () => {
    const issue = makeIssue({
      labels: [
        { name: "status:todo", color: "fff", description: null },
        { name: "bug", color: "fff", description: null },
      ],
    });
    expect(strategy.patchFor(issue, "status:done")).toEqual({
      addLabels: ["status:done"],
      removeLabels: ["status:todo"],
    });
  });

  it("移出到 none 列时只移除 status 标签", () => {
    const issue = makeIssue({ labels: [{ name: "status:todo", color: "fff", description: null }] });
    expect(strategy.patchFor(issue, "none")).toEqual({
      removeLabels: ["status:todo"],
    });
  });
});

describe("state 策略", () => {
  const strategy = createStatusStrategy({ kind: "state" });

  it("固定两列", () => {
    expect(strategy.columns.map((column) => column.id)).toEqual(["open", "closed"]);
  });

  it("按 state 归列", () => {
    expect(strategy.columnOf(makeIssue({ state: "closed" }))).toBe("closed");
  });

  it("移动到 closed 生成 state 补丁", () => {
    expect(strategy.patchFor(makeIssue({}), "closed")).toEqual({ state: "closed" });
  });
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/board/statusStrategy.test.ts`
Expected: FAIL，`Failed to resolve import "./statusStrategy"`

- [ ] **Step 3: 实现策略**

`src/board/statusStrategy.ts`：

```ts
import type { GhIssue, IssuePatch } from "../typesGithub";

export type StatusSource = { kind: "label"; prefix: string } | { kind: "state" };

export interface BoardColumn {
  id: string;
  title: string;
}

export interface StatusStrategy {
  columns: BoardColumn[];
  columnOf(issue: GhIssue): string;
  patchFor(issue: GhIssue, toColumnId: string): IssuePatch;
}

const NONE_COLUMN: BoardColumn = { id: "none", title: "未分类" };

const STATE_COLUMNS: BoardColumn[] = [
  { id: "open", title: "待处理" },
  { id: "closed", title: "已关闭" },
];

function labelColumns(prefix: string): BoardColumn[] {
  return [
    { id: `${prefix}todo`, title: "待办" },
    { id: `${prefix}in-progress`, title: "进行中" },
    { id: `${prefix}done`, title: "已完成" },
  ];
}

function createLabelStrategy(prefix: string): StatusStrategy {
  const known = new Set(labelColumns(prefix).map((column) => column.id));

  return {
    columns: [...labelColumns(prefix), NONE_COLUMN],
    columnOf(issue) {
      const match = issue.labels.find(
        (label) => label.name.startsWith(prefix) && known.has(label.name),
      );
      return match ? match.name : NONE_COLUMN.id;
    },
    patchFor(issue, toColumnId) {
      const removeLabels = issue.labels
        .map((label) => label.name)
        .filter((name) => name.startsWith(prefix));
      if (toColumnId === NONE_COLUMN.id) {
        return removeLabels.length > 0 ? { removeLabels } : {};
      }
      return {
        addLabels: [toColumnId],
        ...(removeLabels.length > 0 ? { removeLabels } : {}),
      };
    },
  };
}

function createStateStrategy(): StatusStrategy {
  return {
    columns: STATE_COLUMNS,
    columnOf(issue) {
      return issue.state;
    },
    patchFor(_issue, toColumnId) {
      return { state: toColumnId === "closed" ? "closed" : "open" };
    },
  };
}

export function createStatusStrategy(source: StatusSource): StatusStrategy {
  return source.kind === "state" ? createStateStrategy() : createLabelStrategy(source.prefix);
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run src/board/statusStrategy.test.ts`
Expected: 9 passed

- [ ] **Step 5: 提交**

```bash
git add src/board/statusStrategy.ts src/board/statusStrategy.test.ts
git commit -m "feat: 实现看板状态源策略"
```

---

### Task 10: 看板静态渲染

**Files:**
- Create: `src/components/IssueCard.tsx`
- Create: `src/components/BoardColumn.tsx`
- Create: `src/components/BoardPane.tsx`
- Modify: `src/App.tsx`、`src/styles.css`

**Interfaces:**
- Consumes: `createStatusStrategy`（Task 9）、`useIssues`（Task 7）、`GhIssue`（Task 4）
- Produces:
  - `<BoardPane repo={string} onRepoChange={(repo: string) => void} />`
  - `<IssueCard issue={GhIssue} draggable onDragStart={(e) => void} />`
  - `<BoardColumn column={BoardColumn} issues={GhIssue[]} />`

- [ ] **Step 1: 实现卡片**

`src/components/IssueCard.tsx`：

```tsx
import type { DragEvent } from "react";
import type { GhIssue } from "../typesGithub";

export function IssueCard({
  issue,
  onDragStart,
}: {
  issue: GhIssue;
  onDragStart: (event: DragEvent<HTMLDivElement>, issue: GhIssue) => void;
}) {
  return (
    <div
      className="issue-card"
      draggable
      onDragStart={(event) => onDragStart(event, issue)}
      title={issue.title}
    >
      <div className="issue-card__title">{issue.title}</div>
      <div className="issue-card__meta">
        <span className="issue-card__number">#{issue.number}</span>
        {issue.milestone ? (
          <span className="issue-card__milestone">{issue.milestone.title}</span>
        ) : null}
      </div>
      {issue.labels.length > 0 ? (
        <div className="issue-card__labels">
          {issue.labels.slice(0, 4).map((label) => (
            <span
              key={label.name}
              className="issue-card__label"
              style={{ borderColor: `#${label.color}` }}
            >
              {label.name}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}
```

- [ ] **Step 2: 实现列**

`src/components/BoardColumn.tsx`：

```tsx
import type { DragEvent } from "react";
import type { GhIssue } from "../typesGithub";
import type { BoardColumn as BoardColumnModel } from "../board/statusStrategy";
import { IssueCard } from "./IssueCard";

export function BoardColumn({
  column,
  issues,
  isDropTarget,
  onDragOver,
  onDragLeave,
  onDrop,
  onCardDragStart,
}: {
  column: BoardColumnModel;
  issues: GhIssue[];
  isDropTarget: boolean;
  onDragOver: (event: DragEvent<HTMLDivElement>, columnId: string) => void;
  onDragLeave: () => void;
  onDrop: (event: DragEvent<HTMLDivElement>, columnId: string) => void;
  onCardDragStart: (event: DragEvent<HTMLDivElement>, issue: GhIssue) => void;
}) {
  return (
    <div
      className={`board-column${isDropTarget ? " board-column--over" : ""}`}
      onDragOver={(event) => onDragOver(event, column.id)}
      onDragLeave={onDragLeave}
      onDrop={(event) => onDrop(event, column.id)}
    >
      <div className="board-column__head">
        <span>{column.title}</span>
        <span className="board-column__count">{issues.length}</span>
      </div>
      <div className="board-column__body">
        {issues.map((issue) => (
          <IssueCard key={issue.number} issue={issue} onDragStart={onCardDragStart} />
        ))}
      </div>
    </div>
  );
}
```

- [ ] **Step 3: 实现看板容器**

`src/components/BoardPane.tsx`：

```tsx
import { useMemo, useState } from "react";
import { createStatusStrategy, type StatusSource } from "../board/statusStrategy";
import { useIssues } from "../hooks/useIssues";
import { BoardColumn } from "./BoardColumn";

const SOURCE_OPTIONS: Array<{ id: string; label: string; source: StatusSource }> = [
  { id: "label", label: "按标签", source: { kind: "label", prefix: "status:" } },
  { id: "state", label: "按开关状态", source: { kind: "state" } },
];

export function BoardPane({
  repo,
  onRepoChange,
}: {
  repo: string;
  onRepoChange: (next: string) => void;
}) {
  const [repoInput, setRepoInput] = useState(repo);
  const [sourceId, setSourceId] = useState("label");
  const { issues, loading, error, reload } = useIssues(repo);

  const source = SOURCE_OPTIONS.find((item) => item.id === sourceId)!.source;
  const strategy = useMemo(() => createStatusStrategy(source), [source]);

  const grouped = useMemo(() => {
    const map = new Map<string, typeof issues>();
    for (const column of strategy.columns) {
      map.set(column.id, []);
    }
    for (const issue of issues) {
      const columnId = strategy.columnOf(issue);
      const bucket = map.get(columnId);
      if (bucket) {
        bucket.push(issue);
      }
    }
    return map;
  }, [issues, strategy]);

  return (
    <section className="pane board-pane">
      <div className="pane__header">
        <form
          className="board-pane__repo"
          onSubmit={(event) => {
            event.preventDefault();
            onRepoChange(repoInput.trim());
          }}
        >
          <input
            className="app__input"
            value={repoInput}
            onChange={(event) => setRepoInput(event.target.value)}
            placeholder="owner/repo，例如 zai-org/ZCode"
            spellCheck={false}
          />
          <button type="submit" className="app__open">
            加载
          </button>
        </form>
        <div className="board-pane__source">
          {SOURCE_OPTIONS.map((option) => (
            <button
              key={option.id}
              type="button"
              className={`view-switcher__tab${sourceId === option.id ? " view-switcher__tab--active" : ""}`}
              onClick={() => setSourceId(option.id)}
            >
              {option.label}
            </button>
          ))}
        </div>
        <button type="button" className="icon-button" onClick={() => void reload()} title="刷新">
          刷新
        </button>
      </div>

      {error ? (
        <div className="board-pane__message">{error}</div>
      ) : loading ? (
        <div className="board-pane__message">正在读取 issue…</div>
      ) : issues.length === 0 ? (
        <div className="board-pane__message">这个仓库还没有 issue</div>
      ) : (
        <div className="board-pane__columns">
          {strategy.columns.map((column) => (
            <BoardColumn
              key={column.id}
              column={column}
              issues={grouped.get(column.id) ?? []}
              isDropTarget={false}
              onDragOver={() => {}}
              onDragLeave={() => {}}
              onDrop={() => {}}
              onCardDragStart={() => {}}
            />
          ))}
        </div>
      )}
    </section>
  );
}
```

- [ ] **Step 4: 替换 App 里的占位**

把 Task 8 写的 `board-placeholder` 分支替换为：

```tsx
{view === "board" ? (
  <BoardPane repo={githubRepo} onRepoChange={setGithubRepo} />
) : errorMessage ? (
```

并在顶部导入：

```tsx
import { BoardPane } from "./components/BoardPane";
```

- [ ] **Step 5: 加样式**

`src/styles.css` 追加：

```css
.board-pane__repo {
  display: flex;
  flex: 1;
  gap: 8px;
  max-width: 520px;
}

.board-pane__source {
  display: inline-flex;
  gap: 2px;
  padding: 2px;
  border: 1px solid var(--border);
  border-radius: 7px;
  background: var(--panel-alt);
}

.board-pane__columns {
  display: flex;
  flex: 1;
  gap: 12px;
  min-height: 0;
  padding: 12px;
  overflow-x: auto;
}

.board-pane__message {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-dim);
  font-size: 13px;
}

.board-column {
  display: flex;
  flex: 0 0 280px;
  flex-direction: column;
  min-height: 0;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--panel);
}

.board-column__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  border-bottom: 1px solid var(--border);
  color: var(--text-dim);
  font-size: 12px;
  font-weight: 500;
}

.board-column__count {
  padding: 1px 6px;
  border-radius: 8px;
  background: var(--panel-alt);
  color: var(--text-faint);
  font-size: 11px;
}

.board-column__body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 8px;
  padding: 8px;
  overflow-y: auto;
}

.issue-card {
  padding: 8px 10px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--panel-alt);
  cursor: grab;
}

.issue-card:hover {
  border-color: var(--accent);
}

.issue-card__title {
  font-size: 12.5px;
  color: var(--text);
  line-height: 1.4;
}

.issue-card__meta {
  display: flex;
  gap: 8px;
  margin-top: 6px;
  color: var(--text-faint);
  font-size: 11px;
}

.issue-card__labels {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 6px;
}

.issue-card__label {
  padding: 0 5px;
  border: 1px solid var(--border);
  border-radius: 4px;
  color: var(--text-dim);
  font-size: 10.5px;
  line-height: 16px;
}
```

- [ ] **Step 6: 浏览器验证**

Run: `npm run dev`，切到看板，输入 `microsoft/vscode` 点加载

Expected:
- 出现 4 列：待办 / 进行中 / 已完成 / 未分类
- 卡片显示标题、编号、标签
- 切到「按开关状态」变成 2 列：待处理 / 已关闭
- 刷新页面后仓库输入框清空（状态未持久化，这是预期行为）

- [ ] **Step 7: 提交**

```bash
git add src/components/IssueCard.tsx src/components/BoardColumn.tsx src/components/BoardPane.tsx src/App.tsx src/styles.css
git commit -m "feat: 看板静态渲染 issue"
```

---

### Task 11: 拖拽改状态

**Files:**
- Modify: `server/githubIssues.ts`（加 `patchIssue`）
- Modify: `server/index.ts`（注册 PATCH 路由）
- Modify: `src/apiGithub.ts`（加 `patchIssue`）
- Modify: `src/components/BoardPane.tsx`（拖拽 + 乐观更新）

**Interfaces:**
- Consumes: `IssuePatch`、`StatusStrategy.patchFor`（Task 9）
- Produces:
  - 后端 `async function patchIssue(repo: string, issueNumber: number, patch: IssuePatch): Promise<GhIssue>`
  - 前端 `async function patchIssue(repo: string, issueNumber: number, patch: IssuePatch): Promise<GhIssue>`
  - `PATCH /api/github/issues/:number?repo=`

- [ ] **Step 1: 后端实现 patchIssue**

在 `server/githubIssues.ts` 末尾追加：

```ts
import type { IssuePatch } from "../src/typesGithub";

export async function patchIssue(
  repo: string,
  issueNumber: number,
  patch: IssuePatch,
): Promise<GhIssue> {
  const args = [`repos/${repo}/issues/${issueNumber}`, "--method", "PATCH"];

  if (patch.state) {
    args.push("-f", `state=${patch.state}`);
  }

  const hasLabelChange =
    (patch.addLabels?.length ?? 0) > 0 || (patch.removeLabels?.length ?? 0) > 0;

  if (hasLabelChange) {
    // GitHub 的 PATCH 会整体替换 labels 数组，必须先读当前标签再合并。
    const current = await runGhApi<RawIssue>([`repos/${repo}/issues/${issueNumber}`]);
    const kept = current.labels
      .map((label) => label.name)
      .filter((name) => !(patch.removeLabels ?? []).includes(name));
    const merged = Array.from(new Set([...kept, ...(patch.addLabels ?? [])]));
    for (const label of merged) {
      args.push("-f", `labels[]=${label}`);
    }
  }

  const updated = await runGhApi<RawIssue>(args);
  return normalizeIssue(updated);
}
```

注意：GitHub 的 PATCH 会整体替换 labels 数组，所以必须先读当前标签再合并，上面的实现就是这样做的（先 GET 再 PATCH 合并后的完整数组）。

- [ ] **Step 2: 注册 PATCH 路由**

在 `server/index.ts` 的 `/api/github/issues` 路由之后加：

```ts
app.patch("/api/github/issues/:number", async (req, res) => {
  try {
    const repo = resolveRepoParam(req.query.repo);
    const issueNumber = Number(req.params.number);
    if (!Number.isInteger(issueNumber) || issueNumber <= 0) {
      res.status(400).json({ error: "issue 编号不合法" });
      return;
    }
    const body = req.body as { state?: "open" | "closed"; addLabels?: string[]; removeLabels?: string[] };
    const updated = await patchIssue(repo, issueNumber, body);
    res.json(updated);
  } catch (error) {
    respondGitHubError(res, error);
  }
});
```

并把导入补全为：

```ts
import { getStatus, listIssues, patchIssue } from "./githubIssues";
```

- [ ] **Step 3: 前端请求函数**

`src/apiGithub.ts` 追加：

```ts
import type { GhIssue, IssuePatch } from "./typesGithub";

export async function patchIssue(
  repo: string,
  issueNumber: number,
  patch: IssuePatch,
): Promise<GhIssue> {
  const params = new URLSearchParams({ repo });
  const response = await fetch(`/api/github/issues/${issueNumber}?${params.toString()}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
  if (!response.ok) {
    throw new Error(await readError(response));
  }
  return (await response.json()) as GhIssue;
}
```

- [ ] **Step 4: 看板接入拖拽**

在 `BoardPane.tsx` 里补充：

```tsx
import type { DragEvent } from "react";
import { useRef } from "react";
import { patchIssue } from "../apiGithub";
import type { GhIssue, IssuePatch } from "../typesGithub";
```

组件内新增状态与处理（替换 Task 10 里传的空回调）：

```tsx
const [dropTarget, setDropTarget] = useState<string | null>(null);
const [issuesOverride, setIssuesOverride] = useState<GhIssue[] | null>(null);
const [actionError, setActionError] = useState<string | null>(null);
const dragRef = useRef<{ number: number; from: string } | null>(null);
const pendingRef = useRef<Set<number>>(new Set());

const currentIssues = issuesOverride ?? issues;

function handleCardDragStart(event: DragEvent<HTMLDivElement>, issue: GhIssue) {
  event.dataTransfer.setData("text/plain", String(issue.number));
  event.dataTransfer.effectAllowed = "move";
  dragRef.current = { number: issue.number, from: strategy.columnOf(issue) };
}

function handleDragOver(event: DragEvent<HTMLDivElement>, columnId: string) {
  event.preventDefault();
  event.dataTransfer.dropEffect = "move";
  setDropTarget(columnId);
}

async function handleDrop(event: DragEvent<HTMLDivElement>, columnId: string) {
  event.preventDefault();
  setDropTarget(null);
  const dragging = dragRef.current;
  dragRef.current = null;
  if (!dragging || dragging.from === columnId || pendingRef.current.has(dragging.number)) {
    return;
  }

  const snapshot = currentIssues;
  const target = snapshot.find((issue) => issue.number === dragging.number);
  if (!target) {
    return;
  }

  const patch = strategy.patchFor(target, columnId);
  const optimistic = applyPatchLocally(snapshot, dragging.number, patch);
  setIssuesOverride(optimistic);
  pendingRef.current.add(dragging.number);
  setActionError(null);

  try {
    await patchIssue(repo, dragging.number, patch);
    setIssuesOverride(null);
  } catch (error) {
    setIssuesOverride(snapshot);
    setActionError(error instanceof Error ? error.message : String(error));
  } finally {
    pendingRef.current.delete(dragging.number);
  }
}
```

同文件底部加辅助函数：

```tsx
function applyPatchLocally(issues: GhIssue[], issueNumber: number, patch: IssuePatch): GhIssue[] {
  return issues.map((issue) => {
    if (issue.number !== issueNumber) {
      return issue;
    }
    // 合并后的标签与状态已经能让 strategy.columnOf 归到目标列，不需要额外分支。
    const labels = issue.labels
      .filter((label) => !(patch.removeLabels ?? []).includes(label.name))
      .concat(
        (patch.addLabels ?? []).map((name) => ({ name, color: "888888", description: null })),
      );
    const state = patch.state ?? issue.state;
    return {
      ...issue,
      labels,
      state,
      closedAt: state === "closed" ? (issue.closedAt ?? new Date().toISOString()) : null,
    };
  });
}
```

把列渲染里传的参数改为：

```tsx
<BoardColumn
  key={column.id}
  column={column}
  issues={(grouped.get(column.id) ?? [])}
  isDropTarget={dropTarget === column.id}
  onDragOver={handleDragOver}
  onDragLeave={() => setDropTarget(null)}
  onDrop={(event, id) => void handleDrop(event, id)}
  onCardDragStart={handleCardDragStart}
/>
```

并把 `grouped` 的输入从 `issues` 改为 `currentIssues`。

在列区域上方加错误条：

```tsx
{actionError ? <div className="board-pane__action-error">{actionError}</div> : null}
```

- [ ] **Step 5: 补样式**

```css
.board-column--over {
  border-color: var(--accent);
  background: var(--hover);
}

.board-pane__action-error {
  padding: 6px 12px;
  border-bottom: 1px solid var(--border);
  background: var(--selected);
  color: var(--text);
  font-size: 12px;
}
```

- [ ] **Step 6: 验证**

用手动方式验证（需要一个你有写权限的仓库）：

1. 打开看板，加载一个可写的仓库
2. 把一张卡从「待办」拖到「已完成」
3. 运行 `gh issue view <编号> --repo <owner/repo> --json labels`，确认标签已变成 `status:done`
4. 断网后拖另一张卡，确认卡片回弹并出现错误条

- [ ] **Step 7: 提交**

```bash
git add server/githubIssues.ts server/index.ts src/apiGithub.ts src/components/BoardPane.tsx src/styles.css
git commit -m "feat: 拖拽卡片修改 issue 状态"
```

---

### Task 12: 新建 issue

**Files:**
- Modify: `server/githubIssues.ts`（加 `createIssue`）
- Modify: `server/index.ts`（注册 POST 路由）
- Modify: `src/apiGithub.ts`
- Create: `src/components/IssueComposer.tsx`
- Modify: `src/components/BoardPane.tsx`

**Interfaces:**
- Consumes: `patchIssue` 同层的 `runGhApi`
- Produces:
  - 后端 `async function createIssue(repo: string, input: { title: string; body?: string; labels?: string[] }): Promise<GhIssue>`
  - 前端 `async function createIssue(repo: string, input: CreateIssueInput): Promise<GhIssue>`
  - `POST /api/github/issues?repo=`

- [ ] **Step 1: 后端实现**

`server/githubIssues.ts` 追加：

```ts
export interface CreateIssueInput {
  title: string;
  body?: string;
  labels?: string[];
}

export async function createIssue(repo: string, input: CreateIssueInput): Promise<GhIssue> {
  const title = input.title.trim();
  if (!title) {
    throw new GitHubError("issue 标题不能为空", 400);
  }

  const args = [`repos/${repo}/issues`, "--method", "POST", "-f", `title=${title}`];
  if (input.body?.trim()) {
    args.push("-f", `body=${input.body}`);
  }
  for (const label of input.labels ?? []) {
    args.push("-f", `labels[]=${label}`);
  }

  const created = await runGhApi<RawIssue>(args);
  return normalizeIssue(created);
}
```

- [ ] **Step 2: 注册路由**

在 PATCH 路由之后加：

```ts
app.post("/api/github/issues", async (req, res) => {
  try {
    const repo = resolveRepoParam(req.query.repo);
    const body = req.body as { title?: string; body?: string; labels?: string[] };
    const created = await createIssue(repo, {
      title: String(body?.title ?? ""),
      body: body?.body,
      labels: body?.labels,
    });
    res.status(201).json(created);
  } catch (error) {
    respondGitHubError(res, error);
  }
});
```

导入补全：

```ts
import { createIssue, getStatus, listIssues, patchIssue } from "./githubIssues";
```

- [ ] **Step 3: 前端请求**

`src/apiGithub.ts` 追加：

```ts
export interface CreateIssueInput {
  title: string;
  body?: string;
  labels?: string[];
}

export async function createIssue(repo: string, input: CreateIssueInput): Promise<GhIssue> {
  const params = new URLSearchParams({ repo });
  const response = await fetch(`/api/github/issues?${params.toString()}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!response.ok) {
    throw new Error(await readError(response));
  }
  return (await response.json()) as GhIssue;
}
```

- [ ] **Step 4: 新建表单组件**

`src/components/IssueComposer.tsx`：

```tsx
import { useState } from "react";
import { createIssue } from "../apiGithub";
import type { GhIssue } from "../typesGithub";

export function IssueComposer({
  repo,
  onCreated,
}: {
  repo: string;
  onCreated: (issue: GhIssue) => void;
}) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) {
    return (
      <button type="button" className="app__open" onClick={() => setOpen(true)}>
        新建 issue
      </button>
    );
  }

  return (
    <form
      className="issue-composer"
      onSubmit={(event) => {
        event.preventDefault();
        if (!title.trim() || submitting) {
          return;
        }
        setSubmitting(true);
        setError(null);
        void createIssue(repo, { title: title.trim(), body })
          .then((issue) => {
            onCreated(issue);
            setTitle("");
            setBody("");
            setOpen(false);
          })
          .catch((caught: unknown) => {
            setError(caught instanceof Error ? caught.message : String(caught));
          })
          .finally(() => setSubmitting(false));
      }}
    >
      <input
        className="app__input"
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        placeholder="issue 标题"
        maxLength={256}
      />
      <textarea
        className="issue-composer__body"
        value={body}
        onChange={(event) => setBody(event.target.value)}
        placeholder="描述（可选）"
        rows={3}
      />
      <div className="issue-composer__actions">
        <button type="submit" className="app__open" disabled={submitting || !title.trim()}>
          {submitting ? "提交中…" : "创建"}
        </button>
        <button type="button" className="app__open" onClick={() => setOpen(false)}>
          取消
        </button>
      </div>
      {error ? <div className="issue-composer__error">{error}</div> : null}
    </form>
  );
}
```

- [ ] **Step 5: 接到看板**

`BoardPane.tsx` 顶部工具区加：

```tsx
<IssueComposer
  repo={repo}
  onCreated={() => {
    setIssuesOverride(null);
    void reload();
  }}
/>
```

导入：

```tsx
import { IssueComposer } from "./IssueComposer";
```

- [ ] **Step 6: 样式**

```css
.issue-composer {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--border);
}

.issue-composer__body {
  min-height: 60px;
  padding: 6px 8px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--bg);
  color: var(--text);
  font-family: inherit;
  font-size: 12px;
  resize: vertical;
}

.issue-composer__actions {
  display: flex;
  gap: 8px;
}

.issue-composer__error {
  color: #f7768e;
  font-size: 12px;
}
```

- [ ] **Step 7: 验证**

1. 看板点「新建 issue」，填标题和描述，创建
2. 页面立即出现卡片；刷新后仍在
3. 打开 GitHub 仓库页面确认 issue 存在
4. 标题留空时创建按钮禁用

- [ ] **Step 8: 提交**

```bash
git add server/githubIssues.ts server/index.ts src/apiGithub.ts src/components/IssueComposer.tsx src/components/BoardPane.tsx src/styles.css
git commit -m "feat: 支持在看板新建 issue"
```

---

### Task 13: 收尾与文档

**Files:**
- Modify: `docs/2026-11-26.md`
- Modify: `README`（无，跳过）

**Interfaces:**
- Consumes: 前 12 个任务的成果
- Produces: 无

- [ ] **Step 1: 全量类型检查与测试**

Run: `npm test && npx tsc --noEmit && npm run build`
Expected: 测试全绿、类型无错、构建成功

- [ ] **Step 2: 端到端回归**

在浏览器依次验证：

- [ ] 图谱视图正常，提交图与连线无误
- [ ] 切到看板，加载仓库，三列/两列切换正确
- [ ] 拖拽改状态成功且刷新后保持
- [ ] 断网时拖拽回弹并提示
- [ ] 新建 issue 成功
- [ ] 深浅色主题切换后看板样式正常
- [ ] 不填仓库时看板显示空态而非报错

- [ ] **Step 3: 写变更日志**

在 `docs/2026-11-26.md` 末尾追加：

```markdown
## [HH:mm:ss] 新增 GitHub issue 看板

- **修改说明**：接入 GitHub REST API，新增看板视图（label / 开关状态两种来源可切换），支持拖拽改状态、乐观更新与失败回滚、新建 issue。后端新增 gh CLI 封装层与错误映射，前端新增 issue 数据 hook、状态源策略与看板组件；同时引入 vitest 覆盖纯函数。
- **受影响文件**：`server/githubCli.ts`、`server/githubRepo.ts`、`server/githubIssues.ts`、`server/index.ts`、`src/typesGithub.ts`、`src/apiGithub.ts`、`src/hooks/useIssues.ts`、`src/board/statusStrategy.ts`、`src/components/BoardPane.tsx`、`src/components/BoardColumn.tsx`、`src/components/IssueCard.tsx`、`src/components/IssueComposer.tsx`、`src/components/ViewSwitcher.tsx`、`src/App.tsx`、`src/styles.css`、`vitest.config.ts`、`package.json`
```

把 `[HH:mm:ss]` 替换成实际时间。

- [ ] **Step 4: 提交**

```bash
git add docs/2026-11-26.md
git commit -m "docs: 记录看板功能变更"
```

---

## 自查结果

**规格覆盖**：S1（Task 2–8）、S2（Task 9–12）全部覆盖。S3–S7 不在本计划范围，规格第 7–11 节留待下一份计划。

**占位符**：无 TBD/TODO。Task 13 里的 `[HH:mm:ss]` 是模板占位，已注明替换方式。

**类型一致性**：
- `IssuePatch` 只在 `src/typesGithub.ts` 定义一次，前端（`statusStrategy.ts`、`apiGithub.ts`）与后端（`server/githubIssues.ts`）都从它导入，不重复声明
- `normalizeIssue` 的输入 `RawIssue` 在 `server/githubIssues.ts` 导出，测试与实现共用
- `createStatusStrategy` 的 `StatusSource` 只含 label 与 state 两种，S7 的 project 分支留到下一计划扩展
- `BoardColumn` 组件名与 `statusStrategy.ts` 里的 `BoardColumn` 接口同名，两者分属不同模块，导入时用别名 `BoardColumnModel` 区分（Task 10 已体现）
