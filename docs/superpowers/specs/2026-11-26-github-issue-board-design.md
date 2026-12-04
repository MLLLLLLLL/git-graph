# GitHub Issue 看板与甘特图 · 设计规格

> 状态：待实施
> 最后更新：2026-11-26
> 适用代码库：git 图谱（Vite + React 19 + TS + Express 5）

## 目录

1. 背景与目标
2. 范围（含非目标）
3. 关键决策记录
4. 数据契约
5. S1 只读接入
6. S2 看板写操作
7. S3 issue 详情与评论
8. S4 label 与 milestone 管理
9. S5 甘特图
10. S6 提交点叠加
11. S7 Projects v2 状态源
12. 三视图状态关系
13. 错误与空态总表
14. 验收清单与风险

## 1. 背景与目标

当前工具只展示提交历史，是一条"只读的时间线"。老大的需求是把它扩展成能承载任务推进的工作台：issue 以看板方式组织、能拖拽推进状态、能用甘特图看时间分布，并且保留提交图谱作为上下文。

数据来自 GitHub，写操作直接落到仓库，不做本地副本。目标是**做完就能日常使用**，而不是演示原型。

## 2. 范围

### 2.1 v1 做什么

| 能力 | 说明 |
|---|---|
| issue 看板 | 列式看板，卡片可拖拽改状态 |
| 三种状态源 | label 驱动 / open-closed / Projects v2 自定义列，界面可切换 |
| issue 详情与评论 | 点卡片展开详情，可查看和发表评论 |
| label 与 milestone 管理 | 列表、新建、编辑、删除 |
| 新建 issue | 表单创建，支持标题、正文、标签、里程碑 |
| 甘特图 | issue 生命周期条 + milestone 分组 + 关联提交点，支持缩放与横向滚动 |
| 提交关联 | 从本地 git log 提取 `#123`，在甘特条上标出 |

### 2.2 v1 明确不做（非目标）

写在这里是为了挡住范围蔓延，实施时不要顺手加：

- **跨仓库搜索与聚合**：一次只接一个 `owner/repo`，不做多仓库合并视图
- **甘特拖拽改日期**：只做缩放和横向滚动。GitHub 上 issue 的创建时间不可改，拖拽没有正确语义，强行绑定 milestone 或自定义字段会把数据搞乱
- **issue 详情内的富文本渲染增强**：正文按纯文本/基础 Markdown 展示，不做代码高亮、图片代理、任务列表勾选回写
- **评论的编辑与删除**：只读已有评论 + 新增评论
- **实时更新**：没有 WebSocket / 轮询，靠手动刷新
- **离线缓存与冲突合并**：无 IndexedDB，不做本地写队列

## 3. 关键决策记录

### D1 · 认证走本机 gh CLI，而不是自建 OAuth 或 octokit

服务端用 `execFile("gh", args)` 调用，gh 自己读 keyring 里的登录态。`GITHUB_TOKEN` 存在时通过子进程环境变量 `GH_TOKEN` 注入兜底。

理由：零配置、不为本项目增加 OAuth 应用、免去 token 存储与刷新逻辑。
代价：运行环境必须装 gh 并登录；收益对个人工具来说压倒性。

### D2 · 三种状态源用策略模式统一，而不是三套看板

看板和拖拽只认一个 `StatusStrategy` 接口，三种来源各自实现。这样看板组件、拖拽逻辑、乐观更新只写一次。

理由：三套独立实现会产生三份拖拽 bug 和三份样式分支。
代价：多一层抽象，新增状态源要写一个实现。

### D3 · 提交关联取本地 git log，不调 timeline API

一次 `git log --all --format=%H%x00%at%x00%s%x1e` 抓最近 2000 条，正则 `/#(\d+)\b/g` 提取。

理由：零网络请求、可离线、一次覆盖所有本地分支；timeline API 要每个 issue 一次请求，rate limit 撑不住。
代价：只覆盖最近 N 条提交，UI 上用 `truncated` 标记提示。

### D4 · 写操作即时生效 + 乐观更新 + 失败回滚

拖拽落点后立刻改本地状态，异步调用 API，失败则恢复快照并显示错误条。

理由：等 API 返回再动卡片会明显卡顿。
代价：需要维护快照和并发锁，见 S2 的实现要求。

## 4. 数据契约

前后端共享，放在 `src/typesGithub.ts`（后端以 `../src/typesGithub` 引用，沿用现有 `types.ts` 的做法）。

```ts
export type GitHubIssueState = "open" | "closed";

export interface GhLabel {
  name: string;
  color: string;            // 6 位 hex，不含 #
  description: string | null;
}

export interface GhMilestone {
  number: number;
  title: string;
  state: GitHubIssueState;
  dueOn: string | null;     // ISO 日期，无时区
  description: string | null;
}

export interface GhIssue {
  number: number;
  nodeId: string;           // Projects v2 添加条目时当 contentId 用
  title: string;
  state: GitHubIssueState;
  stateReason: "completed" | "not_planned" | "reopened" | null;
  createdAt: string;        // ISO UTC
  updatedAt: string;
  closedAt: string | null;
  url: string;
  body: string;
  author: string | null;
  labels: GhLabel[];
  milestone: GhMilestone | null;
  commentCount: number;
}

export interface GhComment {
  id: number;
  author: string | null;
  body: string;
  createdAt: string;
  url: string;
}

export interface GhStatusOption { id: string; name: string; color: string | null }

export interface GhProjectSummary { id: string; number: number; title: string }

export interface GhProjectBoard {
  projectId: string;
  fieldId: string;
  fieldName: string;
  options: GhStatusOption[];
  items: Record<number, { itemId: string; optionId: string | null }>;  // key 是 issue number；经 JSON 序列化后键会变成字符串，读取时用 String(number) 查
}

export interface GhIssueCommitLink {
  issueNumber: number;
  commits: Array<{ hash: string; authoredAtMs: number; subject: string }>;
}

export interface GitHubStatus {
  authenticated: boolean;
  login: string | null;
  scopes: string[];
  owner: string | null;
  repo: string | null;
  repoSource: "param" | "remote" | "none";
}

export type StatusSource =
  | { kind: "label"; prefix: string }     // 默认 "status:"
  | { kind: "state" }
  | { kind: "project"; projectId: string };
```

所有接口的错误响应统一为 `{ error: string }`，沿用 `server/index.ts` 里 `GitHubError instanceof` 回状态码的现有写法。

## 5. S1 · 只读接入

**目标**：能在看板上看到真实的 GitHub issue。

**涉及文件**
- 新增 `server/githubCli.ts`、`server/githubRepo.ts`、`server/githubIssues.ts`
- 修改 `server/index.ts`（注册路由，且必须在 `dist` 静态兜底之前）
- 新增 `src/apiGithub.ts`、`src/hooks/useIssues.ts`
- 新增 `src/components/BoardPane.tsx`、`BoardColumn.tsx`、`IssueCard.tsx`
- 修改 `src/App.tsx`（加视图切换）、`src/styles.css`

**接口**

| 方法 | 路径 | 参数 | 响应 |
|---|---|---|---|
| GET | `/api/github/status` | `?repo=&path=` | `GitHubStatus` |
| GET | `/api/github/issues` | `?repo=&state=all&page=1&perPage=100` | `{ issues: GhIssue[]; hasMore: boolean }` |

**关键逻辑**

- `resolveRepo(input, path)`：优先用显式传入的 `owner/repo`；否则执行 `git remote get-url origin`，用正则解析
  `git@github.com:o/r.git`、`https://github.com/o/r(.git)`、`ssh://git@github.com/o/r`；host 不是 github.com 返回 400
- `runGhApi(path)`：`execFile("gh", ["api", path], { env, timeout: 20000, maxBuffer: 8MB, windowsHide: true })`，非零退出时解析 stderr：
  - 含 `rate limit` → `GitHubError(…, 429)`
  - 含 `Could not resolve to a Repository` / `Not Found` → 404
  - 其余 → 502
- 列表必须过滤 `pull_request` 字段非空的条目（issues API 会把 PR 混进来）
- snake_case 转 camelCase，`labels` 从对象数组压成 `GhLabel[]`，`milestone` 为空时置 null
- `gh auth status` 失败时 `/status` 返回 `authenticated: false`，前端据此提示 `gh auth login`

**验收标准**

- [ ] `curl "http://127.0.0.1:3001/api/github/issues?repo=microsoft/vscode&perPage=5"` 返回 5 条，且没有 PR
- [ ] 看板三列渲染，卡片总数与 API 返回一致
- [ ] 输入一个不存在的仓库，界面显示明确错误而不是白屏
- [ ] 未登录 gh 的环境下，界面提示 `gh auth login`

## 6. S2 · 看板写操作

**目标**：拖动卡片能真的改变 GitHub 上的状态，新建 issue 能落库。

**涉及文件**
- 修改 `server/githubIssues.ts`（PATCH / POST）
- 新增 `src/board/statusStrategy.ts`、`src/components/IssueComposer.tsx`、`StatusSourcePicker.tsx`
- 修改 `IssueCard.tsx`、`BoardPane.tsx`

**接口**

| 方法 | 路径 | 请求体 | 响应 |
|---|---|---|---|
| PATCH | `/api/github/issues/:number?repo=` | `{ state?, addLabels?, removeLabels? }` | `GhIssue` |
| POST | `/api/github/issues?repo=` | `{ title, body?, labels?, milestone? }` | `GhIssue` |

**关键逻辑**

```ts
interface StatusStrategy {
  columns: { id: string; title: string }[];
  columnOf(issue: GhIssue): string;
  move(issue: GhIssue, toColumnId: string): Promise<void>;
}
```

- label 模式：`move` = `addLabels: [目标]`、`removeLabels: 其它所有 prefix 开头的标签`，一次 PATCH 完成，避免中间态
- state 模式：`move` = `state: "open" | "closed"`
- project 模式见 S7

拖拽实现（原生 HTML5）：

1. `onDragStart` 必须 `setData("text/plain", String(number))`，否则 Firefox 拖不动
2. `dragover` 阶段读不到 dataTransfer，另用 `dragRef.current = { number, from }` 记状态
3. 列上用 `onDragOver` + `e.preventDefault()` 才允许落下
4. `onDrop` 里先 `const snapshot = issues`，立即 `setIssues(乐观结果)`，再 `await strategy.move(...)`
5. 失败：`setIssues(snapshot)` + 顶部错误条
6. `pendingRef: Set<number>` 阻止同一张卡并发拖动

**验收标准**

- [ ] 拖一张卡从第一列到第三列，`gh issue view <n> --repo <r> --json labels` 显示标签已更新
- [ ] 断网或改错 repo 时，卡片回弹且显示错误条
- [ ] 新建 issue 后，刷新页面仍在，GitHub 上能看到
- [ ] 同一张卡连续快速拖动两次，不产生两个请求

## 7. S3 · issue 详情与评论

**目标**：点卡片能看到正文和评论，并能发表评论。

**涉及文件**
- 修改 `server/githubIssues.ts`、`src/apiGithub.ts`
- 新增 `src/components/IssueDetail.tsx`
- 修改 `BoardPane.tsx` 布局（右侧详情栏）

**接口**

| 方法 | 路径 | 响应 |
|---|---|---|
| GET | `/api/github/issues/:number?repo=` | `GhIssue`（含 body） |
| GET | `/api/github/issues/:number/comments?repo=` | `{ comments: GhComment[] }` |
| POST | `/api/github/issues/:number/comments?repo=` | `GhComment`（body: `{ body }`） |

**关键逻辑**

- 详情栏跟随当前选中卡片，切换卡片时取消上一个未完成请求（沿用 `generationRef` 模式）
- body 按纯文本渲染并保留换行（`white-space: pre-wrap`），不引 Markdown 渲染库
- 评论框提交后乐观追加，失败回滚并保留草稿内容
- 布局：看板宽度 >= 1100px 时详情栏固定在右侧 360px；更窄时改为下方抽屉

**验收标准**

- [ ] 点卡片能看到标题、正文、标签、里程碑、作者、创建时间
- [ ] 评论数大于 0 的 issue 能看到全部评论，按时间正序
- [ ] 发表评论后 GitHub 上能看到，刷新后仍在
- [ ] 快速切换卡片时不会出现 A 的评论显示在 B 上的串台

## 8. S4 · label 与 milestone 管理

**目标**：不离开工具就能维护标签和里程碑。

**涉及文件**
- 新增 `server/githubLabels.ts`、`server/githubMilestones.ts`
- 新增 `src/components/LabelManager.tsx`、`MilestoneManager.tsx`
- 修改 `server/index.ts`、`src/apiGithub.ts`

**接口**

| 方法 | 路径 | 请求体 |
|---|---|---|
| GET | `/api/github/labels?repo=` | — |
| POST | `/api/github/labels?repo=` | `{ name, color, description? }` |
| PATCH | `/api/github/labels/:name?repo=` | `{ newName?, color?, description? }` |
| DELETE | `/api/github/labels/:name?repo=` | — |
| GET | `/api/github/milestones?repo=` | — |
| POST | `/api/github/milestones?repo=` | `{ title, dueOn?, description? }` |
| PATCH | `/api/github/milestones/:number?repo=` | `{ title?, dueOn?, state?, description? }` |
| DELETE | `/api/github/milestones/:number?repo=` | — |

**关键逻辑**

- label 名可能含 `/`、`#`、空格，路径参数必须 `encodeURIComponent`，后端 `decodeURIComponent` 还原
- 删除是破坏性操作，前端二次确认；删除 label 会从所有 issue 上摘除，必须提示影响
- 颜色输入校验 `^[0-9a-fA-F]{6}$`
- 重名冲突时 GitHub 返回 422，映射成 `GitHubError("同名标签已存在", 422)`

**验收标准**

- [ ] 新建 label 后看板筛选立即出现
- [ ] 删除 label 后有二次确认，确认后 GitHub 上消失
- [ ] 带 `/` 的标签名增删改都正常
- [ ] 创建 milestone 设置截止日后，甘特分组能看到

## 9. S5 · 甘特图

**目标**：看清 issue 的时间分布和版本节奏。

**涉及文件**
- 新增 `src/gantt/timeScale.ts`、`src/gantt/ganttLayout.ts`、`src/components/GanttPane.tsx`
- 修改 `src/App.tsx`、`src/styles.css`

**关键逻辑**

时间域：`start = 本地日地板(min createdAt)`，`end = 本地日天花板(max(closedAt ?? now, now))`，两端各留 2 天。

```ts
buildTimeScale(startMs, endMs, chartWidth, zoom): {
  pxPerMs: number;
  ticks: { ms: number; label: string }[];
  x(ms: number): number;
}
```

- 刻度候选步长 `[1, 2, 7, 14, 30, 90, 180, 365]` 天，选第一个满足 `stepMs * pxPerMs >= 72` 的
- 缩放：`zoom` 取 `1 / 2 / 4`，`pxPerMs` 乘 `zoom`，缩放后超出容器则横向滚动
- 横向滚动时左侧 240px 标题列 `position: sticky; left: 0`

行布局：

- 按 milestone 分组，组内按 `createdAt` 升序；无 milestone 的固定置底，组名「无里程碑」
- 组头行高 28px，issue 行高 26px
- 条：`x(start)` 到 `x(end)`，`min-width: 3px`；已关闭实心，未关闭延伸到今天且尾部 24px 虚线
- today 一条贯穿全高的竖线
- 条的颜色按状态：open 用 `--accent`，closed 用 `--text-faint`

**验收标准**

- [ ] 条的起点与 issue 创建日一致（任取一条对比 GitHub 页面）
- [ ] 未关闭的条延伸到今天，已关闭的停在关闭日
- [ ] 切换缩放后数据不变，只是刻度密度变化
- [ ] milestone 分组顺序和组内顺序符合定义
- [ ] 浅色主题下所有元素可辨识

## 10. S6 · 提交点叠加

**目标**：在甘特条上标出实际开发发生的时点。

**涉及文件**
- 新增 `server/commitIssueLinks.ts`
- 修改 `src/apiGithub.ts`、`GanttPane.tsx`

**接口**

`GET /api/github/issue-commits?path=&maxCommits=2000`
→ `{ links: GhIssueCommitLink[]; truncated: boolean }`

**关键逻辑**

- `git log --all --date-order --format=%H%x00%at%x00%s%x1e -n {maxCommits}`，cwd 用当前图谱仓库根目录
- 正则 `#(\d+)\b` 提取，一条提交可以关联多个 issue
- 按 issue number 聚合，`commits` 内按时间升序
- 结果缓存 60 秒；`truncated = 实际提交数 >= maxCommits`
- 甘特上画 5px 圆点，`<title>` 显示短 hash + subject 截断

**验收标准**

- [ ] 提交信息含 `fix #12` 的提交，点出现在 issue 12 的条上，横坐标对应提交时间
- [ ] 一条提交引用两个 issue 时，两条甘特条上都有点
- [ ] 没有任何关联时，甘特正常显示，不出现空点
- [ ] `truncated` 为真时，页面提示「仅扫描最近 2000 条提交」

## 11. S7 · Projects v2 状态源

**目标**：用 GitHub Projects 的自定义状态列驱动看板。

**涉及文件**
- 新增 `server/githubProjects.ts`
- 修改 `src/apiGithub.ts`、`StatusSourcePicker.tsx`、`statusStrategy.ts`

**接口**

| 方法 | 路径 | 响应 |
|---|---|---|
| GET | `/api/github/projects?repo=` | `{ projects: GhProjectSummary[] }` |
| GET | `/api/github/projects/:id/board?repo=` | `GhProjectBoard` |
| POST | `/api/github/projects/:id/issues/:number/status` | `{ itemId }`（body: `{ fieldId, optionId }`） |

**关键逻辑**

- issue 可能还没被加入 project：先 `addProjectV2ItemById`（`contentId` 用 `GhIssue.nodeId`），再 `updateProjectV2ItemFieldValue`
- 缺 `read:project` scope 时 GraphQL 返回 `INSUFFICIENT_SCOPES`，映射成 `GitHubError(…, 403)` 并带固定文案
- 前端 `/status` 返回的 scopes 里没有 `project` 或 `read:project`，第三项来源禁用，hover 显示 `gh auth refresh -s project`
- 不做 project 的创建/归档，只读取现有 project

**验收标准**

- [ ] 三种状态源可切换，切换后列定义正确
- [ ] 在 project 模式下拖卡片，GitHub Projects 看板上状态同步变化
- [ ] 未授权 project scope 时第三项置灰且有明确指引
- [ ] 不在 project 里的 issue 首次拖拽后会被加入 project

## 12. 三视图状态关系

- `view: "graph" | "board" | "gantt"` 存在 `App`，切换不卸载数据
- `commits`（图谱）与 `issues`（看板/甘特）是两条独立数据线，互不影响
- 看板与甘特共用同一份 `issues`，切视图不重新请求
- 切换仓库（`activePath` 变化）时三条数据全部重置并按当前视图重新拉取
- 每个视图独立维护 loading / error，一个视图失败不影响另一个
- 60 秒内的相同查询走缓存，刷新按钮强制绕过缓存

## 13. 错误与空态总表

| 场景 | 后端 | 前端表现 |
|---|---|---|
| gh 未安装 | 500「gh 命令不可用」 | 空态 + 安装指引链接 |
| gh 未登录 | 401 | 提示运行 `gh auth login` |
| 仓库不存在 / 无权限 | 404 / 403 | 提示检查 owner/repo 与 token 权限 |
| 仓库无 remote 且未填 | 400 | 聚焦到仓库输入框 |
| 仓库零 issue | 200 + 空数组 | 三列空态：「这个仓库还没有 issue」 |
| rate limit | 429 + reset 时间 | 顶部条显示「配额已用尽，xx:xx 后重试」 |
| Projects 缺 scope | 403 | 该状态源禁用 + 刷新命令 |
| 网络超时 | 504 | 错误条 + 重试按钮 |
| 写操作失败 | 4xx/5xx | 回滚 + 错误条，保留用户输入 |

## 14. 验收清单与风险

### 全局完成标准

- [ ] 三类状态源全部可切换且拖拽生效
- [ ] 甘特三条信息（生命周期 / 提交点 / 分组）同时正确
- [ ] 详情、评论、label、milestone 的增删改都能落回 GitHub
- [ ] 深浅色主题下无不可读元素
- [ ] 每个错误场景都有明确文案，不出现白屏或无提示失败

### 风险与应对

| 风险 | 影响 | 应对 |
|---|---|---|
| token 缺 `read:project` | S7 完全不可用 | 检测 scopes，禁用入口并给命令 |
| 大仓库 issue 上千条 | 首屏慢 | 每页 100、上限 1000，缓存 60s |
| 大仓库 git log 慢 | S6 卡顿 | `maxCommits` 上限 5000 + 缓存 |
| label 删除误伤 | 影响他人 | 二次确认 + 显示受影响的 issue 数 |
| 并发拖拽 | 请求乱序 | `pendingRef` 锁单卡 |
| 时区边界 | 甘特差一天 | 统一按本地日边界取整，API 时间转 ms 比较 |
| Express 5 路由顺序 | POST 被 SPA 兜底吞掉 | 新路由全部注册在 `dist` 静态兜底之前，并先挂 `express.json()` |
