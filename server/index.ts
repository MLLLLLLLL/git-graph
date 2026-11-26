import express from "express";
import path from "node:path";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { getCommitGraph, GitGraphError } from "./gitGraph";
import { GitHubError } from "./githubCli";
import { createIssue, getStatus, listIssues, patchIssue } from "./githubIssues";

const here = path.dirname(fileURLToPath(import.meta.url));
// 不用 PORT：开发服务器会注入 PORT 来指定前端端口，会与 API 端口冲突。
const PORT = Number(process.env.GIT_GRAPH_API_PORT ?? 3001);

function parseNumberParam(value: unknown): number | undefined {
  if (typeof value !== "string" || value.trim() === "") {
    return undefined;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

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

const app = express();
app.use(express.json());

app.get("/api/git-graph", async (req, res) => {
  const rawPath = typeof req.query.path === "string" ? req.query.path.trim() : "";
  const repoPath = rawPath || process.cwd();

  try {
    const result = await getCommitGraph(
      repoPath,
      parseNumberParam(req.query.maxCount),
      parseNumberParam(req.query.skip),
    );
    res.json(result);
  } catch (error) {
    if (error instanceof GitGraphError) {
      res.status(error.statusCode).json({ error: error.message });
      return;
    }

    res.status(500).json({ error: error instanceof Error ? error.message : String(error) });
  }
});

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
    const page = Math.max(1, parseNumberParam(req.query.page) ?? 1);
    const perPage = Math.min(100, Math.max(1, parseNumberParam(req.query.perPage) ?? 100));
    const result = await listIssues(repo, page, perPage);
    res.json(result);
  } catch (error) {
    respondGitHubError(res, error);
  }
});

app.patch("/api/github/issues/:number", async (req, res) => {
  try {
    const repo = resolveRepoParam(req.query.repo);
    const issueNumber = Number(req.params.number);
    if (!Number.isInteger(issueNumber) || issueNumber <= 0) {
      res.status(400).json({ error: "issue 编号不合法" });
      return;
    }
    const body = (req.body ?? {}) as {
      state?: unknown;
      addLabels?: unknown;
      removeLabels?: unknown;
    };
    const state = body.state === "open" || body.state === "closed" ? body.state : undefined;
    if (
      (body.state !== undefined && state === undefined) ||
      (body.addLabels !== undefined && !isStringArray(body.addLabels)) ||
      (body.removeLabels !== undefined && !isStringArray(body.removeLabels))
    ) {
      res.status(400).json({ error: "请求体不合法" });
      return;
    }
    const updated = await patchIssue(repo, issueNumber, {
      state,
      addLabels: body.addLabels as string[] | undefined,
      removeLabels: body.removeLabels as string[] | undefined,
    });
    res.json(updated);
  } catch (error) {
    respondGitHubError(res, error);
  }
});

app.post("/api/github/issues", async (req, res) => {
  try {
    const repo = resolveRepoParam(req.query.repo);
    const body = req.body as { title?: unknown; body?: unknown; labels?: unknown };
    if (
      typeof body?.title !== "string" ||
      (body.body !== undefined && typeof body.body !== "string") ||
      (body.labels !== undefined && !isStringArray(body.labels))
    ) {
      res.status(400).json({ error: "请求体不合法" });
      return;
    }
    const created = await createIssue(repo, {
      title: body.title,
      body: body.body,
      labels: body.labels,
    });
    res.status(201).json(created);
  } catch (error) {
    respondGitHubError(res, error);
  }
});

const distDir = path.resolve(here, "..", "dist");
if (existsSync(distDir)) {
  app.use(express.static(distDir));
  app.use((_req, res) => {
    res.sendFile(path.join(distDir, "index.html"));
  });
}

app.listen(PORT, "127.0.0.1", () => {
  console.log(`Git 图谱 API: http://127.0.0.1:${PORT}/api/git-graph`);
});
