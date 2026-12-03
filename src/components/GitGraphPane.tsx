import { useCallback, useMemo, useState, type UIEvent } from "react";
import type { GitCommitGraphCommit } from "../types";
import { layoutGitGraph, type GitGraphLayoutPath } from "../layout/layout";
import { CommitDetail } from "./CommitDetail";
import { RefChip, formatCommitTime, getShortHash } from "./GitGraphDisplay";
import { GitGraphIcon, MergeIcon } from "./icons";
import { RefreshButton } from "./RefreshButton";

export interface GitGraphPaneProps {
  commits: readonly GitCommitGraphCommit[];
  repoRoot?: string;
  hasMore?: boolean;
  loadingMore?: boolean;
  refreshing?: boolean;
  selectedCommitHash: string | null;
  onSelectCommit: (hash: string) => void;
  onLoadMore?: () => void;
  onRefresh?: () => void;
}

const LANE_COUNT = 4;
const NODE_RADIUS = 4;
const SELECTED_NODE_RADIUS = 4.25;
const SELECTED_RING_RADIUS = 5.5;
const LOAD_MORE_SCROLL_THRESHOLD_PX = 96;
const GRAPH_COLUMN_MIN_WIDTH_PX = 56;
const TABLE_COLUMNS = "minmax(260px, 1fr) 128px 112px 84px";

function laneColor(laneIndex: number): string {
  return `var(--lane-${laneIndex % LANE_COUNT})`;
}

function isPathRelated(path: GitGraphLayoutPath, hash: string | null): boolean {
  return Boolean(hash && path.relatedHashes.includes(hash));
}

export function GitGraphPane({
  commits,
  repoRoot,
  hasMore = false,
  loadingMore = false,
  refreshing = false,
  selectedCommitHash,
  onSelectCommit,
  onLoadMore,
  onRefresh,
}: GitGraphPaneProps) {
  const [hoveredCommitHash, setHoveredCommitHash] = useState<string | null>(null);
  const [expandedCommitHash, setExpandedCommitHash] = useState<string | null>(null);
  const layout = useMemo(() => layoutGitGraph(commits), [commits]);
  const highlightedHash = hoveredCommitHash;
  const graphColumnWidth = Math.max(layout.width + 12, GRAPH_COLUMN_MIN_WIDTH_PX);
  const svgHeight = layout.height + layout.rowHeight;
  const expandedCommit = commits.find((commit) => commit.hash === expandedCommitHash) ?? null;

  const handleScroll = useCallback(
    (event: UIEvent<HTMLDivElement>) => {
      if (!hasMore || loadingMore || !onLoadMore) {
        return;
      }

      const target = event.currentTarget;
      const distanceToBottom = target.scrollHeight - target.scrollTop - target.clientHeight;
      if (distanceToBottom <= LOAD_MORE_SCROLL_THRESHOLD_PX) {
        onLoadMore();
      }
    },
    [hasMore, loadingMore, onLoadMore],
  );

  return (
    <section className="pane">
      <div className="pane__header">
        <div className="pane__title">
          <GitGraphIcon className="pane__title-icon" />
          <h2>Git 图谱</h2>
          {repoRoot ? <span className="pane__repo">{repoRoot}</span> : null}
        </div>
        {onRefresh ? (
          <RefreshButton refreshing={refreshing} disabled={loadingMore} onClick={onRefresh} />
        ) : null}
      </div>

      {commits.length === 0 ? (
        <div className="pane__empty">
          <GitGraphIcon className="pane__empty-icon" />
          <p className="pane__empty-title">没有可显示的提交</p>
          <p className="pane__empty-desc">空仓库或该路径下没有 Git 历史。</p>
        </div>
      ) : (
        <div className="pane__scroll" onScroll={handleScroll}>
          <div
            className="graph-grid"
            style={{
              gridTemplateColumns: `minmax(${GRAPH_COLUMN_MIN_WIDTH_PX}px, ${graphColumnWidth}px) minmax(0, 1fr)`,
            }}
          >
            <div className="graph-grid__head">图谱</div>
            <div className="graph-grid__head graph-grid__head--columns">
              <span>说明</span>
              <span>日期</span>
              <span>作者</span>
              <span>提交</span>
            </div>

            <div className="graph-track" style={{ minHeight: svgHeight }}>
              <svg
                className="graph-svg"
                width={graphColumnWidth}
                height={svgHeight}
                viewBox={`0 0 ${graphColumnWidth} ${svgHeight}`}
                role="img"
                aria-label="提交图谱"
              >
                {layout.paths.map((path) => (
                  <path
                    key={path.id}
                    d={path.path}
                    className="graph-path"
                    style={{
                      stroke: laneColor(path.laneIndex),
                      opacity: highlightedHash
                        ? isPathRelated(path, highlightedHash)
                          ? 1
                          : 0.28
                        : 0.55,
                    }}
                  />
                ))}
                {layout.rows.map((row) => {
                  const isSelected = row.commit.hash === selectedCommitHash;
                  return (
                    <g key={row.commit.hash}>
                      <circle
                        cx={row.x}
                        cy={row.y}
                        r={isSelected ? SELECTED_NODE_RADIUS : NODE_RADIUS}
                        className="graph-node"
                        style={{ fill: laneColor(row.laneIndex) }}
                      />
                      {isSelected ? (
                        <circle
                          cx={row.x}
                          cy={row.y}
                          r={SELECTED_RING_RADIUS}
                          className="graph-node-ring"
                          style={{ stroke: laneColor(row.laneIndex) }}
                        />
                      ) : null}
                    </g>
                  );
                })}
              </svg>
            </div>

            <div className="commit-list">
              {layout.rows.map((row) => {
                const isSelected = row.commit.hash === selectedCommitHash;
                const isHovered = row.commit.hash === hoveredCommitHash;
                return (
                  <button
                    key={row.commit.hash}
                    type="button"
                    className={[
                      "commit-row",
                      isSelected ? "commit-row--selected" : "",
                      isHovered && !isSelected ? "commit-row--hovered" : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    style={{ height: layout.rowHeight, gridTemplateColumns: TABLE_COLUMNS }}
                    aria-expanded={expandedCommitHash === row.commit.hash}
                    aria-controls="commit-detail"
                    onClick={() => {
                      onSelectCommit(row.commit.hash);
                      setExpandedCommitHash((current) =>
                        current === row.commit.hash ? null : row.commit.hash,
                      );
                    }}
                    onMouseEnter={() => setHoveredCommitHash(row.commit.hash)}
                    onMouseLeave={() => setHoveredCommitHash(null)}
                    onFocus={() => setHoveredCommitHash(row.commit.hash)}
                    onBlur={() => setHoveredCommitHash(null)}
                  >
                    <span className="commit-row__desc">
                      {row.commit.refs.slice(0, 4).map((refItem) => (
                        <RefChip
                          key={`${row.commit.hash}:${refItem.name}`}
                          commitHash={row.commit.hash}
                          refItem={refItem}
                        />
                      ))}
                      <span className="commit-row__subject">
                        {row.commit.subject || getShortHash(row.commit.hash)}
                      </span>
                      {row.commit.parents.length > 1 ? (
                        <MergeIcon className="commit-row__merge" />
                      ) : null}
                    </span>
                    <span className="commit-row__time">
                      {formatCommitTime(row.commit.authoredAtMs)}
                    </span>
                    <span className="commit-row__author">{row.commit.authorName}</span>
                    <span className="commit-row__hash">{getShortHash(row.commit.hash)}</span>
                  </button>
                );
              })}

              {hasMore && onLoadMore ? (
                <div className="load-more">
                  <button type="button" disabled={loadingMore} onClick={onLoadMore}>
                    {loadingMore ? "加载中…" : "加载更多提交"}
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      )}

      {expandedCommit ? <CommitDetail commit={expandedCommit} /> : null}
    </section>
  );
}
