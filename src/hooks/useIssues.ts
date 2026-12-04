import { useCallback, useEffect, useRef, useState } from "react";
import { fetchGitHubStatus, fetchIssues } from "../apiGithub";
import type { GhIssue, GitHubStatus } from "../typesGithub";

const PAGE_SIZE = 100;

export interface UseIssuesResult {
  issues: GhIssue[];
  status: GitHubStatus | null;
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  error: string | null;
  updateIssues: (updater: (current: GhIssue[]) => GhIssue[]) => void;
  reload: () => Promise<void>;
  loadMore: () => Promise<void>;
}

export function useIssues(repo: string, env: string): UseIssuesResult {
  const [issues, setIssues] = useState<GhIssue[]>([]);
  const [status, setStatus] = useState<GitHubStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [nextPage, setNextPage] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const generationRef = useRef(0);
  const loadedKeyRef = useRef("");

  const load = useCallback(async () => {
    const generation = ++generationRef.current;
    const key = `${env}\0${repo}`;
    const replacing = loadedKeyRef.current !== key;

    setLoadingMore(false);
    if (!repo.trim()) {
      loadedKeyRef.current = key;
      setIssues([]);
      setStatus(null);
      setError(null);
      setLoading(false);
      setHasMore(false);
      setNextPage(null);
      return;
    }

    setLoading(true);
    setError(null);
    if (replacing) {
      setIssues([]);
      setStatus(null);
      setHasMore(false);
      setNextPage(null);
    }

    try {
      const [issuesResult, statusResult] = await Promise.allSettled([
        fetchIssues(repo, env, 1, PAGE_SIZE),
        fetchGitHubStatus(repo, env),
      ]);
      if (generation !== generationRef.current) {
        return;
      }
      if (issuesResult.status === "rejected") {
        throw issuesResult.reason;
      }
      loadedKeyRef.current = key;
      setStatus(statusResult.status === "fulfilled" ? statusResult.value : null);
      setIssues(issuesResult.value.issues);
      setHasMore(issuesResult.value.hasMore);
      setNextPage(issuesResult.value.nextPage);
      if (statusResult.status === "fulfilled" && !statusResult.value.authenticated) {
        setError("gh 未登录，请先执行 gh auth login");
      }
    } catch (caught) {
      if (generation !== generationRef.current) {
        return;
      }
      if (replacing) {
        setIssues([]);
        setStatus(null);
        setHasMore(false);
        setNextPage(null);
      }
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      if (generation === generationRef.current) {
        setLoading(false);
      }
    }
  }, [repo, env]);

  const loadMore = useCallback(async () => {
    if (loading || loadingMore || !hasMore || nextPage === null) {
      return;
    }

    const generation = generationRef.current;
    setLoadingMore(true);
    setError(null);

    try {
      const page = await fetchIssues(repo, env, nextPage, PAGE_SIZE);
      if (generation !== generationRef.current) {
        return;
      }
      // 分页边界上可能重复（例如期间有 issue 被新建或移动），按编号去重后再追加。
      setIssues((current) => {
        const seen = new Set(current.map((issue) => issue.number));
        return [...current, ...page.issues.filter((issue) => !seen.has(issue.number))];
      });
      setHasMore(page.hasMore);
      setNextPage(page.nextPage);
    } catch (caught) {
      if (generation !== generationRef.current) {
        return;
      }
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      if (generation === generationRef.current) {
        setLoadingMore(false);
      }
    }
  }, [env, hasMore, loading, loadingMore, nextPage, repo]);

  const updateIssues = useCallback((updater: (current: GhIssue[]) => GhIssue[]) => {
    setIssues(updater);
  }, []);

  useEffect(() => {
    void load();
    return () => {
      generationRef.current += 1;
    };
  }, [load]);

  return {
    issues,
    status,
    loading,
    loadingMore,
    hasMore,
    error,
    updateIssues,
    reload: load,
    loadMore,
  };
}
