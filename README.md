# Git Graph

<p align="center">
  <a href="https://github.com/MLLLLLLLL/git-graph/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/MLLLLLLLL/git-graph/actions/workflows/ci.yml/badge.svg"></a>
</p>

<p align="center">
  <strong>Graph · Board · Gantt</strong><br>
  Read a Git repository locally: how commits branch and merge, which column an issue sits in, and how long it stayed open.<br>
  <a href="README-zh.md">中文</a>
</p>

The server listens on `127.0.0.1`. Pick an environment and a repository path; `git` and `gh` run there, and only the result comes back.

## Contents

- [Getting started](#getting-started)
- [Three views](#three-views)
- [Environments](#environments)
- [Scripts](#scripts)
- [Configuration](#configuration)
- [How it works](#how-it-works)
- [API](#api)
- [Layout](#layout)
- [Limitations](#limitations)
- [License](#license)

## Getting started

- Node.js `^20.19.0` or `>=22.12.0`
- The board and the issue data on the Gantt view need the [GitHub CLI](https://cli.github.com/), already signed in (`gh auth login`)
- The commit graph needs only `git`

```bash
npm install
npm run dev
```

Open <http://localhost:5173>. The page is served on 5173 and proxies `/api` to the API on 3001.

The production build serves the page and the API from one process:

```bash
npm run build
npm start
```

Open <http://127.0.0.1:3001>.

## Three views

The header switches among three views of the same environment and repository path. When `origin` resolves to `owner/repo`, the board fills that repository in.

### Graph

Lane layout, curved merges, and a color per branch. Each row carries `HEAD`, branch, remote, and tag chips. Hover a commit to light the edges that touch it; click it to read the hash, author, date, and parents. Older history loads a page at a time.

### Board

Issues come from `gh` in the selected environment. Columns come from one of three sources:

| Source | Columns | Dragging a card |
| --- | --- | --- |
| `status:*` labels | The label name without the prefix | Changes labels |
| open / closed | Two fixed columns | Opens or closes the issue |
| A Projects v2 single-select field | The field's options | Sets that field |

Projects v2 needs the `read:project` scope (`gh auth refresh -s project`). Without it, the board explains what is missing and stays as it is.

A drag updates the card immediately. If the request fails, only that card returns to its column. Open a card to read the body and comments, and to post a comment. Labels and milestones are created, edited, and deleted from the board; milestones can be opened or closed. New issues are created here, and the list loads further pages.

### Gantt

One bar per issue, from creation to close. An open issue runs to today and ends in a dashed tail. Bars are grouped by milestone, with issues that have none at the bottom. A dot marks a commit whose message references that issue. Zoom is 1×, 2×, or 4×, and the timeline scrolls horizontally.

Bar dates are the issue's creation and close times on GitHub. The chart displays them.

### Appearance

Dark and light themes are remembered. The three views are drawn in this project: SVG, CSS variables, and the browser's own drag events.

## Environments

| | Local | WSL distribution | SSH host |
| --- | --- | --- | --- |
| How it appears | Always available; cannot be removed | Discovered with `wsl -l -q` | Added in the environment panel |
| Requirements | Any platform | Windows with WSL installed | A local `ssh` client and key-based login on the host |
| Which `gh` the board uses | The local login | `gh` inside that distribution | `gh` on the host |

A repository on WSL or SSH stays where it is. After it loads, `owner/repo` is inferred from `origin`, and issue reads and writes use that machine's `gh` login.

SSH uses key-based login. Run `ssh-copy-id` first. Invocations pass `BatchMode=yes`, so a password prompt fails immediately. The connect timeout is 5 seconds and the overall timeout is 30 seconds. Failures are reported separately: unreachable host, authentication failure, missing directory, and not a git repository.

The API runs commands only for environments already in the saved list. SSH entries live in `~/.git-graph/connections.json` and record the user, host, port, and label.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Run the API and the web dev server together |
| `npm run dev:api` | API only, port 3001 |
| `npm run dev:web` | Web only, port 5173 |
| `npm run build` | Type-check, then build the frontend into `dist/` |
| `npm start` | Serve the API and the built frontend on port 3001 |
| `npm test` | Run the Vitest suite |
| `npm run lint` | Run Biome |

## Configuration

| Variable | Default | Role |
| --- | --- | --- |
| `GIT_GRAPH_API_PORT` | `3001` | API port. Dev tooling uses `PORT` for the frontend, so the API has its own variable. |
| `GITHUB_TOKEN` | unset | Optional. Forwarded to `gh` as `GH_TOKEN`. When unset, the CLI's stored login is used. The token is never returned to the browser. |

## How it works

```mermaid
flowchart LR
  UI["Graph · Board · Gantt"] --> API["API · 127.0.0.1"]
  API --> ENV["Local / WSL / SSH"]
  ENV --> GIT["git log"]
  ENV --> GH["gh"]
```

Commits come from the NUL-separated output of `git log --topo-order --date-order`. A pure function on the client assigns lanes and coordinates, and the result is drawn as SVG.

Issues are normalized to one shared type. A small strategy decides the columns and the patch a move becomes, so the three boards share one drag-and-drop path. Authentication stays with `gh`.

## API

GitHub routes take `repo=owner/name`. Reading a repository outside the local machine also takes `env`.

| Area | Method | Path | Role |
| --- | --- | --- | --- |
| Graph | `GET` | `/api/git-graph` | Paged commit history |
| Repo | `GET` | `/api/repo-info` | Repository root and inferred `owner/repo` |
| Environments | `GET` `POST` | `/api/environments` | List environments, or add an SSH host |
| Environments | `DELETE` | `/api/environments/:id` | Remove an SSH host |
| Environments | `POST` | `/api/environments/:id/test` | Check that the environment can run a command |
| Auth | `GET` | `/api/github/status` | `gh` login state and token scopes |
| Issues | `GET` `POST` | `/api/github/issues` | Paged list, or create |
| Issues | `GET` `PATCH` | `/api/github/issues/:number` | Read, or update state and labels |
| Comments | `GET` `POST` | `/api/github/issues/:number/comments` | Read or post a comment |
| Commit links | `GET` | `/api/github/issue-commits` | Issues referenced from commit messages |
| Labels | `GET` `POST` | `/api/github/labels` | List, or create |
| Labels | `PATCH` `DELETE` | `/api/github/labels/:name` | Update or delete |
| Milestones | `GET` `POST` | `/api/github/milestones` | List, or create |
| Milestones | `PATCH` `DELETE` | `/api/github/milestones/:number` | Update, open or close, or delete |
| Projects | `GET` | `/api/github/projects` | Projects on the repository |
| Projects | `GET` | `/api/github/projects/:id/board` | Columns and cards for one project |
| Projects | `POST` | `/api/github/projects/:id/issues/:number/status` | Set a single-select field |

## Layout

```
server/       Express: git parsing, the gh wrapper, environments, GitHub routes
src/
  layout/     Commit-graph lanes and coordinates
  board/      Board column strategies
  gantt/      Time scale and bar layout
  components/ UI
  hooks/      Data loading
docs/         Change notes and design records
```

## Limitations

- The board loads page by page. Search and filtering are not built yet.
- Commit dots on the Gantt view come from the open repository's log, so they line up when that repository and the board's issues are the same project.
- Writes need push access on the target repository. When access is missing, the UI shows the API error and the card returns to its column.

## License

The layout algorithm and part of the `git log` parsing come from [zai-org/ZCode](https://github.com/zai-org/ZCode) (Apache-2.0). The files and the changes made to them are listed in [NOTICE.md](NOTICE.md). The full license text is [LICENSE-APACHE-2.0](LICENSE-APACHE-2.0).

The rest of this repository is MIT. See [LICENSE](LICENSE).
