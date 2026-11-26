import type { GitCommitGraphCommit } from "../types";
import { RefChip, formatCommitTime, getShortHash } from "./GitGraphDisplay";

export interface CommitDetailProps {
  commit: GitCommitGraphCommit;
}

export function CommitDetail({ commit }: CommitDetailProps) {
  return (
    <div className="commit-detail">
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
          <div className="commit-detail__value commit-detail__value--mono">{commit.hash}</div>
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
