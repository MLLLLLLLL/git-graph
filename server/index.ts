import app from "./app";

// 不用 PORT：开发服务器会注入 PORT 来指定前端端口，会与 API 端口冲突。
const PORT = Number(process.env.GIT_GRAPH_API_PORT ?? 3001);

app.listen(PORT, "127.0.0.1", () => {
  console.log(`Git 图谱 API: http://127.0.0.1:${PORT}/api/git-graph`);
});
