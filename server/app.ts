import express from "express";
import path from "node:path";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { getCommitGraph, getRepoInfo, GitGraphError } from "./gitGraph";
import { EnvironmentError, testEnvironment } from "./executor";
import {
  addSshConnection,
  deleteSshConnection,
  getEnvironment,
  listEnvironments,
} from "./environments";
import { GitHubError } from "./githubCli";
import {
  createComment,
  createIssue,
  getIssue,
  getStatus,
  listComments,
  listIssues,
  patchIssue,
} from "./githubIssues";
import { scanCommitIssueLinks } from "./commitLinks";
import { createLabel, deleteLabel, listLabels, updateLabel } from "./githubLabels";
import {
  createMilestone,
  deleteMilestone,
  listMilestones,
  updateMilestone,
} from "./githubMilestones";
import { getProjectBoard, listProjects, updateProjectIssueStatus } from "./githubProjects";

const here = path.dirname(fileURLToPath(import.meta.url));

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

function respondError(res: express.Response, error: unknown) {
  if (
    error instanceof GitHubError ||
    error instanceof GitGraphError ||
    error instanceof EnvironmentError
  ) {
    res.status(error.statusCode).json({ error: error.message });
    return;
  }
  res.status(500).json({ error: error instanceof Error ? error.message : String(error) });
}

function resolveEnvParam(value: unknown): string {
  const env = typeof value === "string" ? value.trim() : "";
  return env || "local";
}

function isLoopbackHostname(value: string): boolean {
  const hostname = value.trim().toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
}

function isLoopbackOrigin(value: string): boolean {
  try {
    const origin = new URL(value);
    return (
      (origin.protocol === "http:" || origin.protocol === "https:") &&
      isLoopbackHostname(origin.hostname)
    );
  } catch {
    return false;
  }
}

function parseIssueNumber(value: string): number | null {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

const app = express();
app.use((req, res, next) => {
  if (!isLoopbackHostname(req.hostname)) {
    res.status(403).json({ error: "仅允许通过本机地址访问" });
    return;
  }
  const origin = req.get("origin");
  if ((origin && !isLoopbackOrigin(origin)) || req.get("sec-fetch-site") === "cross-site") {
    res.status(403).json({ error: "拒绝跨站请求" });
    return;
  }
  next();
});
app.use(express.json());

app.get("/api/git-graph", async (req, res) => {
  const rawPath = typeof req.query.path === "string" ? req.query.path.trim() : "";

  try {
    const env = await getEnvironment(resolveEnvParam(req.query.env));
    if (!rawPath && env.kind !== "local") {
      res.status(400).json({ error: "远程环境需要提供仓库路径" });
      return;
    }
    const repoPath = rawPath || process.cwd();
    const result = await getCommitGraph(
      repoPath,
      env,
      parseNumberParam(req.query.maxCount),
      parseNumberParam(req.query.skip),
    );
    res.json({ ...result, env: env.id });
  } catch (error) {
    respondError(res, error);
  }
});

app.get("/api/github/status", async (req, res) => {
  const rawRepo = typeof req.query.repo === "string" ? req.query.repo.trim() : "";
  try {
    const env = await getEnvironment(resolveEnvParam(req.query.env));
    const status = await getStatus(rawRepo || null, env);
    res.json(status);
  } catch (error) {
    respondError(res, error);
  }
});

app.get("/api/github/issues", async (req, res) => {
  try {
    const env = await getEnvironment(resolveEnvParam(req.query.env));
    const repo = resolveRepoParam(req.query.repo);
    const page = Math.max(1, parseNumberParam(req.query.page) ?? 1);
    const perPage = Math.min(100, Math.max(1, parseNumberParam(req.query.perPage) ?? 100));
    const result = await listIssues(repo, env, page, perPage);
    res.json(result);
  } catch (error) {
    respondError(res, error);
  }
});

app.patch("/api/github/issues/:number", async (req, res) => {
  try {
    const env = await getEnvironment(resolveEnvParam(req.query.env));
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
    const updated = await patchIssue(repo, env, issueNumber, {
      state,
      addLabels: body.addLabels as string[] | undefined,
      removeLabels: body.removeLabels as string[] | undefined,
    });
    res.json(updated);
  } catch (error) {
    respondError(res, error);
  }
});

app.post("/api/github/issues", async (req, res) => {
  try {
    const env = await getEnvironment(resolveEnvParam(req.query.env));
    const repo = resolveRepoParam(req.query.repo);
    const body = req.body as { title?: unknown; body?: unknown; labels?: unknown };
    if (typeof body?.title !== "string") {
      res.status(400).json({ error: "请提供 issue 标题" });
      return;
    }
    if (
      (body.body !== undefined && typeof body.body !== "string") ||
      (body.labels !== undefined && !isStringArray(body.labels))
    ) {
      res.status(400).json({ error: "请求体不合法" });
      return;
    }
    const created = await createIssue(repo, env, {
      title: body.title,
      body: body.body,
      labels: body.labels,
    });
    res.status(201).json(created);
  } catch (error) {
    respondError(res, error);
  }
});

app.get("/api/environments", async (_req, res) => {
  try {
    res.json(await listEnvironments());
  } catch (error) {
    respondError(res, error);
  }
});

app.post("/api/environments", async (req, res) => {
  try {
    const body = (req.body ?? {}) as {
      label?: unknown;
      user?: unknown;
      host?: unknown;
      port?: unknown;
    };
    if (typeof body.user !== "string" || typeof body.host !== "string") {
      res.status(400).json({ error: "请提供用户名和主机" });
      return;
    }
    if (body.label !== undefined && typeof body.label !== "string") {
      res.status(400).json({ error: "备注名不合法" });
      return;
    }
    if (body.port !== undefined && body.port !== null && typeof body.port !== "number") {
      res.status(400).json({ error: "端口不合法" });
      return;
    }

    const env = await addSshConnection({
      label: typeof body.label === "string" ? body.label : undefined,
      user: body.user,
      host: body.host,
      port: (body.port ?? null) as number | null,
    });
    res.status(201).json(env);
  } catch (error) {
    respondError(res, error);
  }
});

app.delete("/api/environments/:id", async (req, res) => {
  try {
    await deleteSshConnection(req.params.id);
    res.status(204).end();
  } catch (error) {
    respondError(res, error);
  }
});

app.post("/api/environments/:id/test", async (req, res) => {
  try {
    const env = await getEnvironment(req.params.id);
    await testEnvironment(env);
    res.json({ ok: true });
  } catch (error) {
    respondError(res, error);
  }
});

app.get("/api/repo-info", async (req, res) => {
  const rawPath = typeof req.query.path === "string" ? req.query.path.trim() : "";
  if (!rawPath) {
    res.status(400).json({ error: "请提供仓库路径" });
    return;
  }

  try {
    const env = await getEnvironment(resolveEnvParam(req.query.env));
    res.json(await getRepoInfo(rawPath, env));
  } catch (error) {
    respondError(res, error);
  }
});

app.get("/api/github/issues/:number", async (req, res) => {
  try {
    const env = await getEnvironment(resolveEnvParam(req.query.env));
    const repo = resolveRepoParam(req.query.repo);
    const issueNumber = parseIssueNumber(req.params.number);
    if (issueNumber === null) {
      res.status(400).json({ error: "issue 编号不合法" });
      return;
    }
    res.json(await getIssue(repo, env, issueNumber));
  } catch (error) {
    respondError(res, error);
  }
});

app.get("/api/github/issues/:number/comments", async (req, res) => {
  try {
    const env = await getEnvironment(resolveEnvParam(req.query.env));
    const repo = resolveRepoParam(req.query.repo);
    const issueNumber = parseIssueNumber(req.params.number);
    if (issueNumber === null) {
      res.status(400).json({ error: "issue 编号不合法" });
      return;
    }
    res.json({ comments: await listComments(repo, env, issueNumber) });
  } catch (error) {
    respondError(res, error);
  }
});

app.post("/api/github/issues/:number/comments", async (req, res) => {
  try {
    const env = await getEnvironment(resolveEnvParam(req.query.env));
    const repo = resolveRepoParam(req.query.repo);
    const issueNumber = parseIssueNumber(req.params.number);
    if (issueNumber === null) {
      res.status(400).json({ error: "issue 编号不合法" });
      return;
    }
    const body = (req.body ?? {}) as { body?: unknown };
    if (typeof body.body !== "string") {
      res.status(400).json({ error: "评论内容不能为空" });
      return;
    }
    const comment = await createComment(repo, env, issueNumber, body.body);
    res.status(201).json(comment);
  } catch (error) {
    respondError(res, error);
  }
});

app.get("/api/github/issue-commits", async (req, res) => {
  const rawPath = typeof req.query.path === "string" ? req.query.path.trim() : "";
  if (!rawPath) {
    res.status(400).json({ error: "请提供仓库路径" });
    return;
  }
  try {
    const env = await getEnvironment(resolveEnvParam(req.query.env));
    const maxCommits = Math.min(5000, Math.max(1, parseNumberParam(req.query.maxCommits) ?? 2000));
    res.json(await scanCommitIssueLinks(rawPath, env, maxCommits));
  } catch (error) {
    respondError(res, error);
  }
});

app.get("/api/github/labels", async (req, res) => {
  try {
    const env = await getEnvironment(resolveEnvParam(req.query.env));
    const repo = resolveRepoParam(req.query.repo);
    res.json({ labels: await listLabels(repo, env) });
  } catch (error) {
    respondError(res, error);
  }
});

app.post("/api/github/labels", async (req, res) => {
  try {
    const env = await getEnvironment(resolveEnvParam(req.query.env));
    const repo = resolveRepoParam(req.query.repo);
    const body = (req.body ?? {}) as { name?: unknown; color?: unknown; description?: unknown };
    if (typeof body.name !== "string" || typeof body.color !== "string") {
      res.status(400).json({ error: "请提供标签名和颜色" });
      return;
    }
    if (body.description !== undefined && typeof body.description !== "string") {
      res.status(400).json({ error: "描述不合法" });
      return;
    }
    const label = await createLabel(repo, env, {
      name: body.name,
      color: body.color,
      description: typeof body.description === "string" ? body.description : undefined,
    });
    res.status(201).json(label);
  } catch (error) {
    respondError(res, error);
  }
});

app.patch("/api/github/labels/:name", async (req, res) => {
  try {
    const env = await getEnvironment(resolveEnvParam(req.query.env));
    const repo = resolveRepoParam(req.query.repo);
    const body = (req.body ?? {}) as {
      newName?: unknown;
      color?: unknown;
      description?: unknown;
    };
    if (
      (body.newName !== undefined && typeof body.newName !== "string") ||
      (body.color !== undefined && typeof body.color !== "string") ||
      (body.description !== undefined && typeof body.description !== "string")
    ) {
      res.status(400).json({ error: "请求体不合法" });
      return;
    }
    const label = await updateLabel(repo, env, req.params.name, {
      newName: typeof body.newName === "string" ? body.newName : undefined,
      color: typeof body.color === "string" ? body.color : undefined,
      description: typeof body.description === "string" ? body.description : undefined,
    });
    res.json(label);
  } catch (error) {
    respondError(res, error);
  }
});

app.delete("/api/github/labels/:name", async (req, res) => {
  try {
    const env = await getEnvironment(resolveEnvParam(req.query.env));
    const repo = resolveRepoParam(req.query.repo);
    await deleteLabel(repo, env, req.params.name);
    res.status(204).end();
  } catch (error) {
    respondError(res, error);
  }
});

app.get("/api/github/milestones", async (req, res) => {
  try {
    const env = await getEnvironment(resolveEnvParam(req.query.env));
    const repo = resolveRepoParam(req.query.repo);
    res.json({ milestones: await listMilestones(repo, env) });
  } catch (error) {
    respondError(res, error);
  }
});

app.post("/api/github/milestones", async (req, res) => {
  try {
    const env = await getEnvironment(resolveEnvParam(req.query.env));
    const repo = resolveRepoParam(req.query.repo);
    const body = (req.body ?? {}) as { title?: unknown; dueOn?: unknown; description?: unknown };
    if (typeof body.title !== "string") {
      res.status(400).json({ error: "请提供里程碑标题" });
      return;
    }
    if (
      (body.dueOn !== undefined && typeof body.dueOn !== "string") ||
      (body.description !== undefined && typeof body.description !== "string")
    ) {
      res.status(400).json({ error: "请求体不合法" });
      return;
    }
    const milestone = await createMilestone(repo, env, {
      title: body.title,
      dueOn: typeof body.dueOn === "string" ? body.dueOn : undefined,
      description: typeof body.description === "string" ? body.description : undefined,
    });
    res.status(201).json(milestone);
  } catch (error) {
    respondError(res, error);
  }
});

app.patch("/api/github/milestones/:number", async (req, res) => {
  try {
    const env = await getEnvironment(resolveEnvParam(req.query.env));
    const repo = resolveRepoParam(req.query.repo);
    const milestoneNumber = parseIssueNumber(req.params.number);
    if (milestoneNumber === null) {
      res.status(400).json({ error: "里程碑编号不合法" });
      return;
    }
    const body = (req.body ?? {}) as {
      title?: unknown;
      dueOn?: unknown;
      description?: unknown;
      state?: unknown;
    };
    const state = body.state === "open" || body.state === "closed" ? body.state : undefined;
    if (
      (body.title !== undefined && typeof body.title !== "string") ||
      (body.dueOn !== undefined && typeof body.dueOn !== "string") ||
      (body.description !== undefined && typeof body.description !== "string") ||
      (body.state !== undefined && state === undefined)
    ) {
      res.status(400).json({ error: "请求体不合法" });
      return;
    }
    const milestone = await updateMilestone(repo, env, milestoneNumber, {
      title: typeof body.title === "string" ? body.title : undefined,
      dueOn: typeof body.dueOn === "string" ? body.dueOn : undefined,
      description: typeof body.description === "string" ? body.description : undefined,
      state,
    });
    res.json(milestone);
  } catch (error) {
    respondError(res, error);
  }
});

app.delete("/api/github/milestones/:number", async (req, res) => {
  try {
    const env = await getEnvironment(resolveEnvParam(req.query.env));
    const repo = resolveRepoParam(req.query.repo);
    const milestoneNumber = parseIssueNumber(req.params.number);
    if (milestoneNumber === null) {
      res.status(400).json({ error: "里程碑编号不合法" });
      return;
    }
    await deleteMilestone(repo, env, milestoneNumber);
    res.status(204).end();
  } catch (error) {
    respondError(res, error);
  }
});

app.get("/api/github/projects", async (req, res) => {
  try {
    const env = await getEnvironment(resolveEnvParam(req.query.env));
    const repo = resolveRepoParam(req.query.repo);
    res.json({ projects: await listProjects(repo, env) });
  } catch (error) {
    respondError(res, error);
  }
});

app.get("/api/github/projects/:id/board", async (req, res) => {
  try {
    const env = await getEnvironment(resolveEnvParam(req.query.env));
    const repo = resolveRepoParam(req.query.repo);
    res.json(await getProjectBoard(env, req.params.id, repo));
  } catch (error) {
    respondError(res, error);
  }
});

app.post("/api/github/projects/:id/issues/:number/status", async (req, res) => {
  try {
    const env = await getEnvironment(resolveEnvParam(req.query.env));
    const repo = resolveRepoParam(req.query.repo);
    const issueNumber = parseIssueNumber(req.params.number);
    if (issueNumber === null) {
      res.status(400).json({ error: "issue 编号不合法" });
      return;
    }
    const body = (req.body ?? {}) as { fieldId?: unknown; optionId?: unknown };
    if (typeof body.fieldId !== "string" || typeof body.optionId !== "string") {
      res.status(400).json({ error: "请提供 fieldId 与 optionId" });
      return;
    }
    const itemId = await updateProjectIssueStatus({
      repo,
      env,
      projectId: req.params.id,
      issueNumber,
      fieldId: body.fieldId,
      optionId: body.optionId,
    });
    res.json({ itemId });
  } catch (error) {
    respondError(res, error);
  }
});

const distDir = path.resolve(here, "..", "dist");
if (existsSync(distDir)) {
  app.use(express.static(distDir));
  app.use((_req, res) => {
    res.sendFile(path.join(distDir, "index.html"));
  });
}

export default app;
