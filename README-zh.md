# Git 图谱

<p align="center">
  <a href="https://github.com/MLLLLLLLL/git-graph/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/MLLLLLLLL/git-graph/actions/workflows/ci.yml/badge.svg"></a>
</p>

<p align="center">
  <strong>图谱 · 看板 · 甘特</strong><br>
  在本机看清一个 Git 仓库：提交如何分叉与合并，issue 停在哪一列，从创建到关闭走了多久。<br>
  <a href="README.md">English</a>
</p>

服务监听 `127.0.0.1`。选定一个环境里的仓库路径后，`git` 和 `gh` 在那个环境里执行，只把结果传回来。

## 目录

- [快速开始](#快速开始)
- [三种视图](#三种视图)
- [环境](#环境)
- [脚本](#脚本)
- [配置](#配置)
- [实现](#实现)
- [接口](#接口)
- [目录结构](#目录结构)
- [限制](#限制)
- [许可](#许可)

## 快速开始

- Node.js `^20.19.0` 或 `>=22.12.0`
- 看板和甘特上的 issue 需要已登录的 [GitHub CLI](https://cli.github.com/)（`gh auth login`）
- 只看提交图谱时，本机有 `git` 即可

```bash
npm install
npm run dev
```

打开 <http://localhost:5173>。页面在 5173，`/api` 代理到 3001 的接口。

生产构建由同一个进程提供页面和接口：

```bash
npm run build
npm start
```

打开 <http://127.0.0.1:3001>。

## 三种视图

顶栏在三份视图之间切换，读的是同一条「环境 + 仓库路径」。`origin` 能解析出 `owner/repo` 时，看板会自动填上这个仓库。

### 图谱

泳道布局，合并走曲线，分支各自着色。每一行挂着 `HEAD`、分支、远端和标签。悬停一条提交，相连的边会亮起来；点开可以看哈希、作者、日期和父提交。历史按页继续加载。

### 看板

issue 来自所选环境里的 `gh`。列有三种排法：

| 来源 | 列 | 拖一张卡 |
| --- | --- | --- |
| `status:*` 标签 | 去掉前缀后的标签名 | 改标签 |
| open / closed | 打开、关闭两列 | 打开或关闭 issue |
| Projects v2 单选字段 | 项目里的选项 | 改该字段的值 |

Projects v2 需要 `read:project` 权限（`gh auth refresh -s project`）。权限不足时，看板给出说明，并留在原地。

拖拽先更新界面，请求失败只把这一张卡放回原列。点开卡片可以读正文和评论，也可以直接发表评论。标签和里程碑在看板里创建、修改、删除，里程碑可以打开或关闭。新建 issue 不用离开这个视图，列表可以继续往后加载。

### 甘特

每个 issue 一根条，从创建画到关闭。仍打开的 issue 延伸到今天，末端是虚线。按里程碑分组，没有里程碑的排在最后。条上的圆点是提交说明里提到该 issue 的提交。缩放有 1×、2×、4×，时间轴可以横向滚动。

条上的日期来自 GitHub 的创建与关闭时间，甘特图只负责展示。

### 外观

深色与浅色会记在本地。三份视图都由本项目绘制：SVG、CSS 变量，以及浏览器自带的拖拽。

## 环境

| | 本机 | WSL 发行版 | SSH 主机 |
| --- | --- | --- | --- |
| 如何进入列表 | 始终可选，不能删除 | `wsl -l -q` 自动发现 | 在环境面板里添加 |
| 运行条件 | 任意平台 | Windows，且已安装 WSL | 本机有 `ssh`，目标已配置密钥登录 |
| 看板使用的 `gh` | 本机登录态 | 该发行版里的 `gh` | 目标主机上的 `gh` |

读取 WSL 或 SSH 上的仓库时，仓库仍留在原处。加载之后，从该仓库的 `origin` 推断 `owner/repo`，issue 的读写走目标机器自己的 `gh`。

SSH 使用密钥登录。先执行 `ssh-copy-id`；调用时带 `BatchMode=yes`，若仍需要密码会立即失败。连接超时 5 秒，单次命令 30 秒。失败会分开说明：主机不可达、认证失败、目录不存在、不是 git 仓库。

接口只执行连接列表里已经保存的环境。SSH 条目写在 `~/.git-graph/connections.json`，只记录用户、主机、端口和备注。

## 脚本

| 命令 | 作用 |
| --- | --- |
| `npm run dev` | 同时启动接口与前端 |
| `npm run dev:api` | 只启动接口，端口 3001 |
| `npm run dev:web` | 只启动前端，端口 5173 |
| `npm run build` | 类型检查，并把前端构建到 `dist/` |
| `npm start` | 在 3001 上同时提供接口与构建结果 |
| `npm test` | 运行 Vitest |
| `npm run lint` | 运行 Biome |

## 配置

| 变量 | 默认 | 作用 |
| --- | --- | --- |
| `GIT_GRAPH_API_PORT` | `3001` | 接口端口。开发工具会占用 `PORT` 指定前端端口，因此接口使用单独的变量。 |
| `GITHUB_TOKEN` | 空 | 可选。以 `GH_TOKEN` 交给 `gh`。留空时使用 CLI 已保存的登录。令牌不会返回给浏览器。 |

## 实现

```mermaid
flowchart LR
  UI["图谱 · 看板 · 甘特"] --> API["API · 127.0.0.1"]
  API --> ENV["本机 / WSL / SSH"]
  ENV --> GIT["git log"]
  ENV --> GH["gh"]
```

提交来自 `git log --topo-order --date-order` 的 NUL 分隔输出。前端用纯函数算出泳道和坐标，再画成 SVG。

issue 在服务端收成同一套类型。列如何划分、拖过去要提交什么修改，由一个很小的策略决定，因此三种看板共用同一套拖拽。登录态留在 `gh` 里。

## 接口

GitHub 相关请求带 `repo=owner/name`。读取非本机仓库时再带 `env`。

| 范围 | 方法 | 路径 | 作用 |
| --- | --- | --- | --- |
| 图谱 | `GET` | `/api/git-graph` | 分页的提交历史 |
| 仓库 | `GET` | `/api/repo-info` | 仓库根目录与推断出的 `owner/repo` |
| 环境 | `GET` `POST` | `/api/environments` | 列出环境，或新增 SSH 主机 |
| 环境 | `DELETE` | `/api/environments/:id` | 删除一条 SSH 主机 |
| 环境 | `POST` | `/api/environments/:id/test` | 测试该环境能否执行命令 |
| 登录态 | `GET` | `/api/github/status` | `gh` 登录状态与 token 权限 |
| Issue | `GET` `POST` | `/api/github/issues` | 分页列表，或新建 |
| Issue | `GET` `PATCH` | `/api/github/issues/:number` | 读取，或修改状态与标签 |
| 评论 | `GET` `POST` | `/api/github/issues/:number/comments` | 读取或发表评论 |
| 提交关联 | `GET` | `/api/github/issue-commits` | 提交说明里提到的 issue |
| 标签 | `GET` `POST` | `/api/github/labels` | 列表，或新建 |
| 标签 | `PATCH` `DELETE` | `/api/github/labels/:name` | 修改或删除 |
| 里程碑 | `GET` `POST` | `/api/github/milestones` | 列表，或新建 |
| 里程碑 | `PATCH` `DELETE` | `/api/github/milestones/:number` | 修改、开关，或删除 |
| Projects | `GET` | `/api/github/projects` | 仓库下的项目 |
| Projects | `GET` | `/api/github/projects/:id/board` | 单个项目的列与卡片 |
| Projects | `POST` | `/api/github/projects/:id/issues/:number/status` | 更新单选字段 |

## 目录结构

```
server/       Express：git 解析、gh 封装、环境与 GitHub 路由
src/
  layout/     提交图谱的泳道与坐标
  board/      看板列策略
  gantt/      时间刻度与条形布局
  components/ 界面
  hooks/      数据加载
docs/         变更记录与设计说明
```

## 限制

- 看板按页加载，还没有搜索和筛选。
- 甘特图上的提交圆点来自当前仓库的日志，与看板上的 issue 属于同一项目时才对得上。
- 写操作需要目标仓库的推送权限。权限不足时，界面显示接口返回的错误，卡片回到原列。

## 许可

布局算法和一部分 `git log` 解析来自 [zai-org/ZCode](https://github.com/zai-org/ZCode)（Apache-2.0）。对应文件与改动见 [NOTICE.md](NOTICE.md)，许可全文见 [LICENSE-APACHE-2.0](LICENSE-APACHE-2.0)。

其余代码以 MIT 发布，见 [LICENSE](LICENSE)。
