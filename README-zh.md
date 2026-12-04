# Git 图谱

[![CI](https://github.com/MLLLLLLLL/git-graph/actions/workflows/ci.yml/badge.svg)](https://github.com/MLLLLLLLL/git-graph/actions/workflows/ci.yml)

一个在本机运行的 Git 仓库阅读工具：把提交历史画成分支图谱，并把仓库的 GitHub issue 放进一块看板。

English version: [README.md](README.md)

## 功能

**提交图谱**

- 泳道式布局，带合并曲线和按分支区分的配色
- 每行显示 `HEAD`、分支、远端和标签
- 悬停提交高亮与之相连的连线
- 点击查看哈希、作者、日期和父提交
- 历史较长时可分段加载

**Issue 看板**

- 通过所选环境的 `gh` CLI 读取任意仓库的 issue
- 三种分列方式：按 `status:*` 标签、按 open/closed 状态，或按 GitHub Projects v2 的单选字段（需要 `read:project` 权限）
- 在列之间拖拽卡片即可更新 GitHub 上的 issue，界面先乐观更新，失败时只回滚这一张卡
- 点卡片查看正文与评论，也可以直接发表评论
- 在看板上管理标签与里程碑：新建、删除，以及开启/关闭里程碑
- 可直接在看板里新建 issue
- issue 可分页加载更多

**甘特图**

- 每个 issue 一根条形，从创建到关闭；未关闭的延伸到今天并留虚线尾巴
- 按 milestone 分组，没有里程碑的排在最后
- 条上的圆点标出提交信息里引用了该 issue 的提交
- 支持 1× / 2× / 4× 缩放与横向滚动

**界面**

- 深色与浅色主题，选择会被记住
- 没有引入 UI、图表或拖拽库——只用原生 SVG、CSS 变量和浏览器拖拽事件

## 环境要求

- Node.js `^20.19.0` 或 `>=22.12.0`
- 已安装并登录 [GitHub CLI](https://cli.github.com/)（`gh auth login`）

只使用提交图谱时不需要 `gh`，看板功能需要。读取 WSL 需要 Windows 且已安装 WSL；读取 SSH 主机需要 `ssh` 客户端并已配置免密登录。

## 快速开始

```bash
npm install
npm run dev
```

打开 http://localhost:5173 。前端跑在 5173，并把 `/api` 代理到 3001 的接口服务。

如果要用生产构建：

```bash
npm run build
npm start
```

然后打开 http://127.0.0.1:3001 ，Express 会同时提供接口和构建好的前端。

## 脚本

| 命令 | 说明 |
| --- | --- |
| `npm run dev` | 同时启动接口与前端开发服务 |
| `npm run dev:api` | 只启动接口服务，端口 3001 |
| `npm run dev:web` | 只启动前端开发服务，端口 5173 |
| `npm run build` | 类型检查后把前端构建到 `dist/` |
| `npm start` | 用 3001 端口同时提供接口与构建产物 |
| `npm test` | 运行 vitest 测试 |
| `npm run lint` | 运行 Biome 检查 |

## 配置

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `GIT_GRAPH_API_PORT` | `3001` | 接口服务监听端口。刻意不使用 `PORT`：开发工具会注入它来指定前端端口，二者会冲突。 |
| `GITHUB_TOKEN` | — | 可选。会以 `GH_TOKEN` 传给 `gh`。不设置时使用 CLI 已保存的登录态。该 token 不会返回给浏览器。 |

## 连接远程环境

除了运行本服务的机器，还可以读取 WSL 发行版或 SSH 主机里的仓库。只传回结果，不会把仓库克隆到本地。

- **WSL** —— 通过 `wsl -l -q` 自动发现发行版（仅 Windows；其它平台会提示不适用）。
- **SSH** —— 在环境管理面板里添加（用户、主机、端口、可选备注名）。只支持密钥免密登录，请先 `ssh-copy-id`；调用时带 `BatchMode=yes`，需要密码时会立即失败而不是挂住。
- **范围** —— 接口只接受已保存列表中的环境，不会对从外部传入的任意主机执行命令。
- **存储** —— SSH 连接保存在 `~/.git-graph/connections.json`，不存任何凭据。
- **看板** —— 同样在所选环境里执行 `gh`：加载远程仓库后从 `origin` 推断 `owner/repo`，读写 issue 用目标机器自己的 `gh` 登录态；环境为本机时才用本机 CLI。目标机器需要安装并登录 `gh`。

命令分别通过 `wsl.exe -d <发行版> -e` 和 `ssh` 执行，连接超时 5 秒、整体超时 30 秒。错误会区分「连不上」「认证失败」「目录不存在」「不是 git 仓库」。

## 实现思路

**提交图谱**：接口层执行 `git log --topo-order --date-order`，按 NUL 分隔解析出提交；前端把提交列表交给一个纯函数完成泳道分配与像素坐标计算，再用原生 SVG 画出连线与节点。

**Issue 看板**：接口层调用 `gh` CLI，认证完全交给 CLI 处理。issue 被归一化成前后端共享的类型，再由一个很小的策略接口决定「看板有哪些列」以及「移动一张卡对应什么请求」——因此按标签和按状态两种看板共用同一套拖拽代码。

## 接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/git-graph` | 本地仓库的提交历史 |
| GET | `/api/github/status` | 登录状态与 token scopes |
| GET | `/api/github/issues` | issue 列表，带分页游标 |
| POST | `/api/github/issues` | 新建 issue |
| PATCH | `/api/github/issues/:number` | 修改状态或标签 |

## 目录结构

```
server/          Express 接口层：git log 解析、gh CLI 封装、GitHub 路由
src/
  layout/        提交图谱布局（纯函数）
  board/         看板列策略（纯函数）
  components/    界面组件
  hooks/         数据加载
docs/           变更日志
```

## 已知限制

- 看板按页读取 issue，暂不支持搜索和筛选
- Projects v2 状态源需要 `read:project` 权限（`gh auth refresh -s project`），没有权限时看板会给出提示而不是列
- 甘特条是只读的：GitHub 上 issue 的日期不可改，所以不支持拖拽调整排期
- 提交点来自本地仓库的日志，只有当看板的 issue 与图谱的仓库属于同一项目时才会对上
- 写操作需要对目标仓库有推送权限；只读仓库会显示接口返回的错误并让卡片回弹

## 来源声明

提交图谱的布局算法与部分 `git log` 解析移植自 [zai-org/ZCode](https://github.com/zai-org/ZCode)（Apache-2.0）。具体文件与改动见 [NOTICE.md](NOTICE.md)。

## 许可证

MIT，见 [LICENSE](LICENSE)。

移植自 [zai-org/ZCode](https://github.com/zai-org/ZCode) 的文件沿用 Apache-2.0 并保留原始版权声明，全文见 [LICENSE-APACHE-2.0](LICENSE-APACHE-2.0)，具体文件见 [NOTICE.md](NOTICE.md)。
