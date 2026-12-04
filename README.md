# Git Graph

[![CI](https://github.com/MLLLLLLLL/git-graph/actions/workflows/ci.yml/badge.svg)](https://github.com/MLLLLLLLL/git-graph/actions/workflows/ci.yml)

A local web tool for reading a Git repository at a glance: commit history drawn as a branch graph, plus a kanban board for the repository's GitHub issues.

中文说明见 [README-zh.md](README-zh.md).

## Features

**Commit graph**

- Lane-based layout with merge curves and per-branch coloring
- `HEAD`, branch, remote and tag refs shown as chips on each row
- Hover a commit to highlight the edges connected to it
- Click a commit to inspect its hash, author, date and parents
- Load more history incrementally

**Issue board**

- Load any repository's issues through the selected environment's `gh` CLI
- Three board sources: `status:*` labels, open/closed state, or a GitHub Projects v2 single-select field (needs the `read:project` scope)
- Drag a card between columns to update the issue on GitHub. Updates apply optimistically and roll back per card if the request fails
- Click a card to read its body and comments, and post a comment
- Manage labels and milestones from the board: create and delete them, and open or close milestones
- Create issues without leaving the board
- Load more issues incrementally

**Gantt timeline**

- One bar per issue, from creation to close — open issues extend to today with a dashed tail
- Grouped by milestone, with issues that have none at the bottom
- Dots on a bar mark commits whose message references that issue
- 1× / 2× / 4× zoom with horizontal scrolling

**Interface**

- Dark and light themes, remembered across sessions
- No UI, charting or drag-and-drop libraries — plain SVG, CSS variables and native drag events

## Requirements

- Node.js `^20.19.0` or `>=22.12.0`
- [GitHub CLI](https://cli.github.com/) installed and authenticated (`gh auth login`)

The commit graph works without `gh`. The issue board needs it. Reading a WSL distribution needs Windows with WSL installed; reading an SSH host needs an `ssh` client and key-based login.

## Getting started

```bash
npm install
npm run dev
```

Open http://localhost:5173. The web app runs on port 5173 and proxies `/api` to the API server on port 3001.

To run the production build instead:

```bash
npm run build
npm start
```

Then open http://127.0.0.1:3001 — Express serves both the API and the built frontend.

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Run the API and web dev servers together |
| `npm run dev:api` | API only, port 3001 |
| `npm run dev:web` | Web only, port 5173 |
| `npm run build` | Type-check, then build the frontend into `dist/` |
| `npm start` | Serve the API plus the built frontend from port 3001 |
| `npm test` | Run the vitest suite |
| `npm run lint` | Run Biome lint checks |

## Configuration

| Variable | Default | Description |
| --- | --- | --- |
| `GIT_GRAPH_API_PORT` | `3001` | Port the API listens on. `PORT` is deliberately ignored: dev tooling injects it to pick the frontend port. |
| `GITHUB_TOKEN` | — | Optional. Forwarded to `gh` as `GH_TOKEN`. When unset, the CLI's stored login is used. The token is never returned to the browser. |

## Remote environments

Besides the machine running this service, a repository can be read inside a WSL distribution or on an SSH host. Only the result is transferred — nothing is cloned locally.

- **WSL** — distributions are discovered automatically through `wsl -l -q` (Windows only; on other platforms the WSL section simply reports that it is not applicable).
- **SSH** — add a host from the environment manager (user, host, port, optional label). Only key-based passwordless login is supported: run `ssh-copy-id` first. SSH is invoked with `BatchMode=yes`, so a password prompt fails fast instead of hanging.
- **Scope** — the API only accepts environments that are present in the saved list; it never runs commands against an arbitrary host passed in from outside.
- **Storage** — SSH entries live in `~/.git-graph/connections.json`. No credentials are stored.
- **Board** — also runs `gh` in the selected environment. After loading a remote repository it infers `owner/repo` from `origin`, and reads or writes issues using that machine's `gh` login; the local CLI is used when the environment is local. `gh` must be installed and authenticated on that machine.

Commands go through `wsl.exe -d <distro> -e` or `ssh`, with a 5-second connect timeout and a 30-second overall timeout. Failures are reported as separate messages for unreachable host, authentication failure, missing directory, and "not a git repository".

## How it works

**Commit graph.** The server runs `git log --topo-order --date-order` and parses the NUL-separated output into commits. The client feeds that list to a pure layout function that assigns lanes and pixel coordinates, then renders paths and nodes as plain SVG.

**Issue board.** The server shells out to the `gh` CLI, so authentication is entirely the CLI's concern. Issues are normalized into a shared TypeScript shape, and a small strategy interface decides what the board columns are and how a move is expressed as an API patch — which lets the label-based and state-based boards share the same drag-and-drop code.

## API

| Method | Path | Description |
| --- | --- | --- |
| GET | `/api/git-graph` | Commit history for a local repository path |
| GET | `/api/github/status` | Login state and token scopes |
| GET | `/api/github/issues` | Issue list with a pagination cursor |
| POST | `/api/github/issues` | Create an issue |
| PATCH | `/api/github/issues/:number` | Update state or labels |

## Project structure

```
server/          Express API: git log parsing, gh CLI wrapper, GitHub routes
src/
  layout/        Commit graph layout (pure functions)
  board/         Board column strategies (pure functions)
  components/    UI components
  hooks/         Data loading
docs/            Change log
```

## Limitations

- The board reads issues page by page; there is no search or filtering yet
- The Projects v2 source requires the `read:project` scope (`gh auth refresh -s project`); without it the board shows a prompt instead of columns
- Gantt bars are read-only: issue dates cannot be edited on GitHub, so there is no drag-to-reschedule
- Commit dots come from the local repository's log, so they only line up when the board's issues and the graph's repository are the same project
- Write actions require push access to the target repository; read-only repositories show the API's error and roll the card back

## Attribution

The commit graph layout algorithm and part of the `git log` parsing are ported from [zai-org/ZCode](https://github.com/zai-org/ZCode), licensed under Apache-2.0. See [NOTICE.md](NOTICE.md) for the exact files and the changes made.

## License

MIT — see [LICENSE](LICENSE).

The files ported from [zai-org/ZCode](https://github.com/zai-org/ZCode) remain under Apache-2.0 with their original copyright; the full text is bundled at [LICENSE-APACHE-2.0](LICENSE-APACHE-2.0), and [NOTICE.md](NOTICE.md) lists which files those are.
