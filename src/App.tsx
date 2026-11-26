import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { fetchCommitGraph } from "./api";
import { BoardPane } from "./components/BoardPane";
import { GitGraphPane } from "./components/GitGraphPane";
import { MoonIcon, SunIcon } from "./components/icons";
import { ViewSwitcher, type AppView } from "./components/ViewSwitcher";
import type { GitCommitGraphCommit } from "./types";

const PAGE_SIZE = 50;

type Theme = "dark" | "light";

const THEME_STORAGE_KEY = "git-graph-theme";

function readStoredTheme(): Theme {
  try {
    return localStorage.getItem(THEME_STORAGE_KEY) === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}

export function App() {
  const [pathInput, setPathInput] = useState("");
  const [repoRoot, setRepoRoot] = useState<string | undefined>(undefined);
  const [commits, setCommits] = useState<GitCommitGraphCommit[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [selectedCommitHash, setSelectedCommitHash] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [theme, setTheme] = useState<Theme>(readStoredTheme);
  const [view, setView] = useState<AppView>("graph");
  const [githubRepo, setGithubRepo] = useState("");

  // 关闭/切换仓库后旧请求仍可能返回；用代号让过期结果失效。
  const generationRef = useRef(0);
  const activePathRef = useRef("");
  const loadingMoreRef = useRef(false);

  const loadInitial = useCallback(async (repoPath: string) => {
    const generation = ++generationRef.current;
    activePathRef.current = repoPath;
    loadingMoreRef.current = false;
    setLoading(true);
    setLoadingMore(false);
    setRefreshing(false);
    setErrorMessage(null);
    setCommits([]);
    setHasMore(false);
    setSelectedCommitHash(null);

    try {
      const result = await fetchCommitGraph(repoPath, PAGE_SIZE, 0);
      if (generation !== generationRef.current) return;
      setCommits(result.commits);
      setHasMore(result.hasMore);
      setRepoRoot(result.repoRoot);
      setSelectedCommitHash(result.commits[0]?.hash ?? null);
    } catch (error: unknown) {
      if (generation !== generationRef.current) return;
      setErrorMessage(error instanceof Error ? error.message : String(error));
    } finally {
      if (generation === generationRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // 隐私模式下写入会抛错，主题仍然在当前会话生效。
    }
  }, [theme]);

  useEffect(() => {
    void loadInitial("");
  }, [loadInitial]);

  const refresh = useCallback(async () => {
    if (loading || loadingMore || refreshing) return;

    const generation = generationRef.current;
    setRefreshing(true);
    setErrorMessage(null);

    try {
      const result = await fetchCommitGraph(activePathRef.current, PAGE_SIZE, 0);
      if (generation !== generationRef.current) return;
      setCommits(result.commits);
      setHasMore(result.hasMore);
      setRepoRoot(result.repoRoot);
      setSelectedCommitHash(result.commits[0]?.hash ?? null);
    } catch (error: unknown) {
      if (generation !== generationRef.current) return;
      setErrorMessage(error instanceof Error ? error.message : String(error));
    } finally {
      if (generation === generationRef.current) {
        setRefreshing(false);
      }
    }
  }, [loading, loadingMore, refreshing]);

  const loadMore = useCallback(async () => {
    if (loading || loadingMore || refreshing || loadingMoreRef.current || !hasMore) return;

    const generation = generationRef.current;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    setErrorMessage(null);

    try {
      const result = await fetchCommitGraph(activePathRef.current, PAGE_SIZE, commits.length);
      if (generation !== generationRef.current) return;
      setCommits((current) => [...current, ...result.commits]);
      setHasMore(result.hasMore);
    } catch (error: unknown) {
      if (generation !== generationRef.current) return;
      setErrorMessage(error instanceof Error ? error.message : String(error));
    } finally {
      if (generation === generationRef.current) {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      }
    }
  }, [commits.length, hasMore, loading, loadingMore, refreshing]);

  const handleSubmit = useCallback(
    (event: FormEvent) => {
      event.preventDefault();
      void loadInitial(pathInput.trim());
    },
    [loadInitial, pathInput],
  );

  return (
    <div className="app">
      <header className="app__bar">
        <span className="app__brand">Git 图谱</span>
        <ViewSwitcher value={view} onChange={setView} />
        <form className="app__form" onSubmit={handleSubmit}>
          <input
            className="app__input"
            value={pathInput}
            onChange={(event) => setPathInput(event.target.value)}
            placeholder="输入仓库路径，留空使用服务端当前目录"
            spellCheck={false}
          />
          <button type="submit" className="app__open" disabled={loading}>
            打开
          </button>
        </form>
        <button
          type="button"
          className="theme-toggle"
          title={theme === "dark" ? "切换到浅色主题" : "切换到深色主题"}
          aria-label={theme === "dark" ? "切换到浅色主题" : "切换到深色主题"}
          onClick={() => setTheme((current) => (current === "dark" ? "light" : "dark"))}
        >
          {theme === "dark" ? (
            <SunIcon className="theme-toggle__icon" />
          ) : (
            <MoonIcon className="theme-toggle__icon" />
          )}
        </button>
      </header>

      <main className="app__main">
        <div className="view-panel" style={{ display: view === "graph" ? "flex" : "none" }}>
          {errorMessage ? (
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
        </div>
        <div className="view-panel" style={{ display: view === "board" ? "flex" : "none" }}>
          <BoardPane key={githubRepo} repo={githubRepo} onRepoChange={setGithubRepo} />
        </div>
      </main>
    </div>
  );
}
