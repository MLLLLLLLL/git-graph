import { useEffect, useRef, useState } from "react";
import { createComment, fetchComments, fetchIssueDetail } from "../apiGithub";
import type { GhComment, GhIssue } from "../typesGithub";
import { RefChip } from "./GitGraphDisplay";

function formatTime(iso: string | null): string {
  if (!iso) {
    return "-";
  }
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

export function IssueDetail({
  repo,
  env,
  issueNumber,
  onClose,
}: {
  repo: string;
  env: string;
  issueNumber: number;
  onClose: () => void;
}) {
  const [issue, setIssue] = useState<GhIssue | null>(null);
  const [comments, setComments] = useState<GhComment[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitNotice, setSubmitNotice] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);

  // 快速点不同卡片时，旧请求可能后返回；用代号让过期结果失效。
  const generationRef = useRef(0);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const previousIssueNumberRef = useRef<number | null>(null);

  useEffect(() => {
    if (previousIssueNumberRef.current !== issueNumber) {
      closeButtonRef.current?.focus();
      previousIssueNumberRef.current = issueNumber;
    }
  }, [issueNumber]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: retryToken 用于重新请求当前 issue。
  useEffect(() => {
    const generation = ++generationRef.current;
    setLoading(true);
    setError(null);
    setIssue(null);
    setComments([]);
    setDraft("");
    setSubmitError(null);
    setSubmitNotice(null);

    void Promise.all([
      fetchIssueDetail(repo, env, issueNumber),
      fetchComments(repo, env, issueNumber),
    ])
      .then(([detail, list]) => {
        if (generation !== generationRef.current) return;
        setIssue(detail);
        setComments(list);
      })
      .catch((caught: unknown) => {
        if (generation !== generationRef.current) return;
        setError(caught instanceof Error ? caught.message : String(caught));
      })
      .finally(() => {
        if (generation === generationRef.current) {
          setLoading(false);
        }
      });

    return () => {
      generationRef.current += 1;
    };
  }, [env, issueNumber, repo, retryToken]);

  async function handleSubmitComment() {
    const body = draft.trim();
    if (!body || submitting) {
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    setSubmitNotice(null);

    try {
      const created = await createComment(repo, env, issueNumber, body);
      setComments((current) => [...current, created]);
      setDraft("");
      setSubmitNotice("评论已发表");
    } catch (caught) {
      setSubmitError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <aside
      className="issue-detail"
      aria-label={`issue #${issueNumber} 详情`}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !submitting) onClose();
      }}
    >
      <div className="issue-detail__head">
        <span className="issue-detail__number">#{issueNumber}</span>
        <button
          type="button"
          className="icon-button"
          onClick={onClose}
          title="关闭详情"
          aria-label="关闭 issue 详情"
          ref={closeButtonRef}
        >
          ×
        </button>
      </div>

      {loading ? (
        <div className="issue-detail__message" role="status">
          正在读取详情…
        </div>
      ) : error ? (
        <div className="issue-detail__message" role="alert">
          <p>{error}</p>
          <button
            type="button"
            className="app__open"
            onClick={() => setRetryToken((current) => current + 1)}
          >
            重试
          </button>
        </div>
      ) : issue ? (
        <>
          <h3 className="issue-detail__title">{issue.title}</h3>

          <div className="issue-detail__meta">
            <span className={issue.state === "closed" ? "issue-detail__state issue-detail__state--closed" : "issue-detail__state"}>
              {issue.state === "closed" ? "已关闭" : "开启中"}
            </span>
            <span>{issue.author ?? "未知作者"}</span>
            <span>{formatTime(issue.createdAt)}</span>
            {issue.milestone ? <span>{issue.milestone.title}</span> : null}
          </div>

          {issue.labels.length > 0 ? (
            <div className="issue-detail__labels">
              {issue.labels.map((label) => (
                <RefChip key={label.name} commitHash={`detail-${issue.number}`} refItem={{ name: label.name, kind: "branch" }} />
              ))}
            </div>
          ) : null}

          <div className="issue-detail__body">{issue.body || "（没有正文）"}</div>

          <div className="issue-detail__comments">
            <div className="issue-detail__comments-title">评论（{comments.length}）</div>
            {comments.length === 0 ? (
              <div className="issue-detail__message">还没有评论</div>
            ) : (
              comments.map((comment) => (
                <div key={comment.id} className="issue-detail__comment">
                  <div className="issue-detail__comment-meta">
                    <strong>{comment.author ?? "未知"}</strong>
                    <span>{formatTime(comment.createdAt)}</span>
                  </div>
                  <div className="issue-detail__comment-body">{comment.body}</div>
                </div>
              ))
            )}
          </div>

          <form
            className="issue-detail__form"
            onSubmit={(event) => {
              event.preventDefault();
              void handleSubmitComment();
            }}
          >
            <textarea
              className="issue-composer__body"
              value={draft}
              onChange={(event) => {
                setDraft(event.target.value);
                setSubmitNotice(null);
              }}
              onKeyDown={(event) => {
                if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
                  event.preventDefault();
                  void handleSubmitComment();
                }
              }}
              placeholder="写下评论…"
              aria-label="评论内容"
              rows={3}
              disabled={submitting}
            />
            <div className="issue-detail__form-actions">
              <span className="issue-detail__hint">Ctrl + Enter 发表</span>
              <button type="submit" className="app__open" disabled={submitting || !draft.trim()}>
                {submitting ? "提交中…" : "发表评论"}
              </button>
            </div>
            {submitNotice ? (
              <div className="env-manager__notice" role="status">
                {submitNotice}
              </div>
            ) : null}
            {submitError ? (
              <div className="issue-detail__error" role="alert">
                {submitError}
              </div>
            ) : null}
          </form>
        </>
      ) : null}
    </aside>
  );
}
