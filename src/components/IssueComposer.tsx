import { useEffect, useRef, useState } from "react";
import { createIssue } from "../apiGithub";
import type { GhIssue } from "../typesGithub";

export function IssueComposer({
  repo,
  env,
  onCreated,
}: {
  repo: string;
  env: string;
  onCreated: (issue: GhIssue) => void;
}) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const titleRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) titleRef.current?.focus();
  }, [open]);

  const canCreate = repo.trim() !== "";

  if (!open) {
    return (
      <button
        type="button"
        className="app__open issue-composer__toggle"
        disabled={!canCreate}
        title={canCreate ? undefined : "请先加载仓库"}
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
      >
        新建 issue
      </button>
    );
  }

  return (
    <form
      className="issue-composer"
      onKeyDown={(event) => {
        if (event.key === "Escape" && !submitting) {
          setError(null);
          setOpen(false);
        }
      }}
      onSubmit={(event) => {
        event.preventDefault();
        if (!canCreate || !title.trim() || submitting) {
          return;
        }
        setSubmitting(true);
        setError(null);
        void createIssue(repo, env, { title: title.trim(), body })
          .then((issue) => {
            onCreated(issue);
            setTitle("");
            setBody("");
            setOpen(false);
          })
          .catch((caught: unknown) => {
            // 失败时保留已填写的标题与正文，用户可以直接重试或修改。
            setError(caught instanceof Error ? caught.message : String(caught));
          })
          .finally(() => setSubmitting(false));
      }}
    >
      <input
        className="app__input"
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        placeholder="issue 标题"
        aria-label="issue 标题"
        maxLength={256}
        ref={titleRef}
        disabled={submitting}
      />
      <textarea
        className="issue-composer__body"
        value={body}
        onChange={(event) => setBody(event.target.value)}
        placeholder="描述（可选）"
        aria-label="issue 描述"
        rows={3}
        disabled={submitting}
      />
      <div className="issue-composer__actions">
        <button
          type="submit"
          className="app__open"
          disabled={!canCreate || submitting || !title.trim()}
        >
          {submitting ? "提交中…" : "创建"}
        </button>
        <button
          type="button"
          className="app__open"
          disabled={submitting}
          onClick={() => {
            setError(null);
            setOpen(false);
          }}
        >
          取消
        </button>
      </div>
      {!canCreate ? (
        <div className="issue-composer__error">请先加载仓库</div>
      ) : error ? (
        <div className="issue-composer__error" role="alert">
          {error}
        </div>
      ) : null}
    </form>
  );
}
