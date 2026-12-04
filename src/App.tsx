import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { fetchCommitGraph, fetchEnvironments, fetchRepoInfo } from "./api";
import { fetchCommitIssueLinks } from "./apiGithub";
import { BoardPane } from "./components/BoardPane";
import { EnvironmentManager } from "./components/EnvironmentManager";
import { EnvironmentPicker } from "./components/EnvironmentPicker";
import { GanttPane } from "./components/GanttPane";
import { GitGraphPane } from "./components/GitGraphPane";
import { MoonIcon, SunIcon } from "./components/icons";
import { ViewSwitcher, type AppView } from "./components/ViewSwitcher";
import { useIssues } from "./hooks/useIssues";
import type { Environment, GitCommitGraphCommit } from "./types";
import type { GhIssueCommitLink } from "./typesGithub";

const PAGE_SIZE = 50;

type Theme = "dark" | "light";

const THEME_STORAGE_KEY = "git-graph-theme";

function readStoredTheme(): Theme {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === "light" || stored === "dark") {
      return stored;
    }
  } catch {
    // 无法读取存储时仍可使用系统偏好。
  }
  return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

const FALLBACK_ENVIRONMENTS: Environment[] = [{ id: "local", kind: "local", label: "本机" }];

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

  const [environments, setEnvironments] = useState<Environment[]>(FALLBACK_ENVIRONMENTS);
  const [wslSupported, setWslSupported] = useState(false);
  const [wslAvailable, setWslAvailable] = useState(false);
  const [envId, setEnvId] = useState("local");
  const [managerOpen, setManagerOpen] = useState(false);
  const [commitLinks, setCommitLinks] = useState<GhIssueCommitLink[]>([]);
  const [linksTruncated, setLinksTruncated] = useState(false);

  // 看板与甘特共用同一份 issue 数据，切视图不会重复请求。
  const issuesState = useIssues(githubRepo, envId);

  // 关闭/切换仓库后旧请求仍可能返回；用代号让过期结果失效。
  const generationRef = useRef(0);
  const activePathRef = useRef("");
  const activeEnvRef = useRef("local");
  const loadingMoreRef = useRef(false);
  const githubRepoRef = useRef("");
  const inferredGithubRepoRef = useRef("");

  const applyInferredRepo = useCallback((inferred: string) => {
    const current = githubRepoRef.current;
    if (!current || current === inferredGithubRepoRef.current) {
      githubRepoRef.current = inferred;
      setGithubRepo(inferred);
    }
    inferredGithubRepoRef.current = inferred;
  }, []);

  const loadEnvironments = useCallback(async () => {
    try {
      const result = await fetchEnvironments();
      setEnvironments(result.environments.length > 0 ? result.environments : FALLBACK_ENVIRONMENTS);
      setWslSupported(result.wslSupported);
      setWslAvailable(result.wslAvailable);
    } catch {
      // 环境列表拿不到时退回只用本机，不影响原有的图谱功能。
      setEnvironments(FALLBACK_ENVIRONMENTS);
    }
  }, []);

  const loadCommitLinks = useCallback(
    async (repoPath: string, env: string, generation: number) => {
      if (!repoPath) {
        setCommitLinks([]);
        setLinksTruncated(false);
        return;
      }
      try {
        const result = await fetchCommitIssueLinks(repoPath, env);
        if (generation !== generationRef.current) return;
        setCommitLinks(result.links);
        setLinksTruncated(result.truncated);
      } catch {
        if (generation !== generationRef.current) return;
        // 提交关联是增强信息，抓不到就留空，不影响甘特主体。
        setCommitLinks([]);
        setLinksTruncated(false);
      }
    },
    [],
  );

  const loadInitial = useCallback(async (repoPath: string, env: string) => {
    const generation = ++generationRef.current;
    activePathRef.current = repoPath;
    activeEnvRef.current = env;
    loadingMoreRef.current = false;
    setLoading(true);
    setLoadingMore(false);
    setRefreshing(false);
    setErrorMessage(null);
    setCommits([]);
    setHasMore(false);
    setRepoRoot(undefined);
    setCommitLinks([]);
    setLinksTruncated(false);
    setSelectedCommitHash(null);

    try {
      const result = await fetchCommitGraph(repoPath, env, PAGE_SIZE, 0);
      if (generation !== generationRef.current) return;
      setCommits(result.commits);
      setHasMore(result.hasMore);
      setRepoRoot(result.repoRoot);
      setSelectedCommitHash(result.commits[0]?.hash ?? null);

      void fetchRepoInfo(result.repoRoot, env)
        .then((info) => {
          if (generation !== generationRef.current) return;
          applyInferredRepo(
            info.githubOwner && info.githubRepo ? `${info.githubOwner}/${info.githubRepo}` : "",
          );
        })
        .catch(() => {
          if (generation !== generationRef.current) return;
          applyInferredRepo("");
        });
      void loadCommitLinks(result.repoRoot, env, generation);
    } catch (error: unknown) {
      if (generation !== generationRef.current) return;
      setErrorMessage(error instanceof Error ? error.message : String(error));
    } finally {
      if (generation === generationRef.current) {
        setLoading(false);
      }
    }
  }, [applyInferredRepo, loadCommitLinks]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // 隐私模式下写入会抛错，主题仍然在当前会话生效。
    }
  }, [theme]);

  useEffect(() => {
    void loadEnvironments();
  }, [loadEnvironments]);

  useEffect(() => {
    void loadInitial("", "local");
  }, [loadInitial]);

  const refresh = useCallback(async () => {
    if (loading || loadingMore || refreshing) return;

    const generation = generationRef.current;
    setRefreshing(true);
    setErrorMessage(null);

    try {
      const result = await fetchCommitGraph(
        activePathRef.current,
        activeEnvRef.current,
        PAGE_SIZE,
        0,
      );
      if (generation !== generationRef.current) return;
      setCommits(result.commits);
      setHasMore(result.hasMore);
      setRepoRoot(result.repoRoot);
      setSelectedCommitHash((current) =>
        current && result.commits.some((commit) => commit.hash === current)
          ? current
          : (result.commits[0]?.hash ?? null),
      );
      void loadCommitLinks(result.repoRoot, activeEnvRef.current, generation);
    } catch (error: unknown) {
      if (generation !== generationRef.current) return;
      setErrorMessage(error instanceof Error ? error.message : String(error));
    } finally {
      if (generation === generationRef.current) {
        setRefreshing(false);
      }
    }
  }, [loadCommitLinks, loading, loadingMore, refreshing]);

  const loadMore = useCallback(async () => {
    if (loading || loadingMore || refreshing || loadingMoreRef.current || !hasMore) return;

    const generation = generationRef.current;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    setErrorMessage(null);

    try {
      const result = await fetchCommitGraph(
        activePathRef.current,
        activeEnvRef.current,
        PAGE_SIZE,
        commits.length,
      );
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
      void loadInitial(pathInput.trim(), envId);
    },
    [envId, loadInitial, pathInput],
  );

  const handleEnvChange = useCallback(
    (next: string) => {
      setEnvId(next);
      void loadInitial(activePathRef.current, next);
    },
    [loadInitial],
  );

  const handleRepoChange = useCallback((next: string) => {
    githubRepoRef.current = next;
    setGithubRepo(next);
  }, []);

  useEffect(() => {
    if (environments.some((environment) => environment.id === envId)) return;
    setEnvId("local");
    void loadInitial(activePathRef.current, "local");
  }, [environments, envId, loadInitial]);

  const activeEnvironment = environments.find((env) => env.id === envId);
  const isRemote = activeEnvironment ? activeEnvironment.kind !== "local" : false;

  return (
    <div className="app">
      <header className="app__bar">
        <span className="app__brand">Git 图谱</span>
        <ViewSwitcher value={view} onChange={setView} />
        <EnvironmentPicker
          environments={environments}
          value={envId}
          onChange={handleEnvChange}
          onManage={() => setManagerOpen(true)}
        />
        <form className="app__form" onSubmit={handleSubmit}>
          <input
            className="app__input"
            value={pathInput}
            onChange={(event) => setPathInput(event.target.value)}
            placeholder={
              isRemote ? "目标机器上的仓库绝对路径，例如 /home/you/project" : "输入仓库路径，留空使用服务端当前目录"
            }
            aria-label="仓库路径"
            spellCheck={false}
          />
          <button type="submit" className="app__open" disabled={loading}>
            {loading ? "打开中…" : "打开"}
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

      {managerOpen ? (
        <EnvironmentManager
          environments={environments}
          wslSupported={wslSupported}
          wslAvailable={wslAvailable}
          onClose={() => setManagerOpen(false)}
          onChanged={loadEnvironments}
        />
      ) : null}

      <main className="app__main">
        <div
          className="view-panel"
          id="view-panel-graph"
          role="tabpanel"
          aria-labelledby="view-tab-graph"
          hidden={view !== "graph"}
        >
          {errorMessage ? (
            <div
              className={`app__error${commits.length > 0 ? " app__error--inline" : ""}`}
              role="alert"
            >
              <strong>{commits.length > 0 ? "刷新失败，已保留当前提交" : "读取失败"}</strong>
              <p>{errorMessage}</p>
              <button
                type="button"
                className="app__open"
                onClick={
                  commits.length > 0
                    ? () => void refresh()
                    : () => void loadInitial(activePathRef.current, activeEnvRef.current)
                }
              >
                重试
              </button>
            </div>
          ) : null}
          {loading ? (
            <div className="app__loading" role="status">
              正在读取 Git 历史…
            </div>
          ) : commits.length === 0 && errorMessage ? null : (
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
        <div
          className="view-panel"
          id="view-panel-board"
          role="tabpanel"
          aria-labelledby="view-tab-board"
          hidden={view !== "board"}
        >
          <BoardPane
            key={`${envId}:${githubRepo}`}
            repo={githubRepo}
            env={envId}
            issues={issuesState.issues}
            loading={issuesState.loading}
            loadingMore={issuesState.loadingMore}
            hasMore={issuesState.hasMore}
            error={issuesState.error}
            updateIssues={issuesState.updateIssues}
            reload={issuesState.reload}
            loadMore={issuesState.loadMore}
            onRepoChange={handleRepoChange}
          />
        </div>
        <div
          className="view-panel"
          id="view-panel-gantt"
          role="tabpanel"
          aria-labelledby="view-tab-gantt"
          hidden={view !== "gantt"}
        >
          <GanttPane
            repo={githubRepo}
            issues={issuesState.issues}
            links={commitLinks}
            linksTruncated={linksTruncated}
            loading={issuesState.loading}
            loadingMore={issuesState.loadingMore}
            error={issuesState.error}
            onRefresh={() => void issuesState.reload()}
          />
        </div>
      </main>
    </div>
  );
}
