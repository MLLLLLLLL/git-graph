import { useCallback, useEffect, useRef, useState } from "react";
import { fetchGitHubStatus, fetchIssues } from "../apiGithub";
import type { GhIssue, GitHubStatus } from "../typesGithub";

export interface UseIssuesResult {
  issues: GhIssue[];
  status: GitHubStatus | null;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
}

export function useIssues(repo: string): UseIssuesResult {
  const [issues, setIssues] = useState<GhIssue[]>([]);
  const [status, setStatus] = useState<GitHubStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const generationRef = useRef(0);

  const load = useCallback(async () => {
    const generation = ++generationRef.current;

    if (!repo.trim()) {
      setIssues([]);
      setStatus(null);
      setError(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const [issuesResult, statusResult] = await Promise.allSettled([
        fetchIssues(repo),
        fetchGitHubStatus(repo),
      ]);
      if (generation !== generationRef.current) {
        return;
      }
      if (issuesResult.status === "rejected") {
        throw issuesResult.reason;
      }
      setStatus(statusResult.status === "fulfilled" ? statusResult.value : null);
      setIssues(issuesResult.value.issues);
      if (statusResult.status === "fulfilled" && !statusResult.value.authenticated) {
        setError("gh 未登录，请先执行 gh auth login");
      }
    } catch (caught) {
      if (generation !== generationRef.current) {
        return;
      }
      setIssues([]);
      setStatus(null);
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      if (generation === generationRef.current) {
        setLoading(false);
      }
    }
  }, [repo]);

  useEffect(() => {
    void load();
    return () => {
      generationRef.current += 1;
    };
  }, [load]);

  return { issues, status, loading, error, reload: load };
}
