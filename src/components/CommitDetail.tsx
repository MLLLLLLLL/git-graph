import { useState } from "react";
import type { GitCommitGraphCommit } from "../types";
import { RefChip, formatCommitTime, getShortHash } from "./GitGraphDisplay";

export interface CommitDetailProps {
  commit: GitCommitGraphCommit;
}

export function CommitDetail({ commit }: CommitDetailProps) {
  const [copyResult, setCopyResult] = useState<{ hash: string; ok: boolean } | null>(null);
  const currentCopyResult = copyResult?.hash === commit.hash ? copyResult : null;

  async function copyHash() {
    try {
      if (!navigator.clipboard) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(commit.hash);
      setCopyResult({ hash: commit.hash, ok: true });
    } catch {
      setCopyResult({ hash: commit.hash, ok: false });
    }
  }

  return (
    <div className="commit-detail" id="commit-detail">
      <div className="commit-detail__main">
        <div className="commit-detail__label">提交说明</div>
        <div className="commit-detail__subject">
          {commit.subject || getShortHash(commit.hash)}
        </div>
        {commit.refs.length > 0 ? (
          <div className="commit-detail__refs">
            {commit.refs.map((refItem) => (
              <RefChip key={refItem.name} commitHash={commit.hash} refItem={refItem} />
            ))}
          </div>
        ) : null}
      </div>
      <div className="commit-detail__grid">
        <div className="commit-detail__field">
          <div className="commit-detail__label">完整哈希</div>
          <div className="commit-detail__hash">
            <div
              className={`commit-detail__value commit-detail__value--mono${currentCopyResult && !currentCopyResult.ok ? " commit-detail__value--selectable" : ""}`}
              title={commit.hash}
            >
              {commit.hash}
            </div>
            <button type="button" className="env-manager__link" onClick={() => void copyHash()}>
              复制
            </button>
          </div>
          {currentCopyResult ? (
            <div
              className={currentCopyResult.ok ? "commit-detail__copy-status" : "issue-detail__error"}
              role={currentCopyResult.ok ? "status" : "alert"}
            >
              {currentCopyResult.ok ? "已复制完整哈希" : "复制失败，请选中左侧哈希手动复制"}
            </div>
          ) : null}
        </div>
        <div className="commit-detail__field">
          <div className="commit-detail__label">作者</div>
          <div className="commit-detail__value">{commit.authorName || "-"}</div>
        </div>
        <div className="commit-detail__field">
          <div className="commit-detail__label">时间</div>
          <div className="commit-detail__value">{formatCommitTime(commit.authoredAtMs) || "-"}</div>
        </div>
        <div className="commit-detail__field">
          <div className="commit-detail__label">父提交</div>
          <div className="commit-detail__value commit-detail__value--mono">
            {commit.parents.length > 0 ? commit.parents.map(getShortHash).join(", ") : "-"}
          </div>
        </div>
      </div>
    </div>
  );
}
