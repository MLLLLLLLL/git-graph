import express from "express";
import path from "node:path";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { getCommitGraph, GitGraphError } from "./gitGraph";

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

const app = express();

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
