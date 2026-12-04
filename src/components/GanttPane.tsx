import { useMemo, useState } from "react";
import type { GhIssue, GhIssueCommitLink } from "../typesGithub";
import { layoutGantt, issueTimeRange } from "../gantt/ganttLayout";
import { buildTimeScale } from "../gantt/timeScale";
import { RefreshButton } from "./RefreshButton";

const BASE_CHART_WIDTH = 1200;
const TICK_AREA_HEIGHT = 36;
const BAR_HEIGHT = 10;
const COMMIT_DOT_RADIUS = 2.5;

export function GanttPane({
  repo,
  issues,
  links,
  linksTruncated,
  loading,
  loadingMore,
  error,
  onRefresh,
}: {
  repo: string;
  issues: GhIssue[];
  links: GhIssueCommitLink[];
  linksTruncated: boolean;
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
  onRefresh: () => void;
}) {
  const [zoom, setZoom] = useState(1);

  const now = Date.now();
  const layout = useMemo(() => layoutGantt(issues), [issues]);
  const commitsByIssue = useMemo(() => {
    const map = new Map<number, GhIssueCommitLink["commits"]>();
    for (const link of links) {
      map.set(link.issueNumber, link.commits);
    }
    return map;
  }, [links]);

  const bounds = useMemo(() => {
    if (issues.length === 0) {
      return { startMs: now, endMs: now };
    }
    let start = Number.POSITIVE_INFINITY;
    let end = Number.NEGATIVE_INFINITY;
    for (const issue of issues) {
      const range = issueTimeRange(issue, now);
      start = Math.min(start, range.startMs);
      end = Math.max(end, range.endMs);
    }
    return { startMs: start, endMs: end };
  }, [issues, now]);

  const scale = useMemo(
    () =>
      buildTimeScale({
        startMs: bounds.startMs,
        endMs: bounds.endMs,
        chartWidth: BASE_CHART_WIDTH,
        zoom,
      }),
    [bounds.endMs, bounds.startMs, zoom],
  );

  if (!repo.trim()) {
    return <div className="gantt__message">先在图谱里打开一个仓库，或到看板填入 owner/repo</div>;
  }
  if (error && issues.length === 0) {
    return (
      <div className="gantt__message gantt__message--error" role="alert">
        <span>{error}</span>
        <button type="button" className="app__open" onClick={onRefresh}>
          重试
        </button>
      </div>
    );
  }
  if (loading && issues.length === 0) {
    return (
      <div className="gantt__message" role="status">
        正在读取 issue…
      </div>
    );
  }
  if (issues.length === 0) {
    return <div className="gantt__message">这个仓库还没有 issue</div>;
  }

  const svgHeight = TICK_AREA_HEIGHT + layout.height;
  const todayX = now >= scale.startMs && now <= scale.endMs ? scale.x(now) : null;

  return (
    <section className="pane gantt">
      <div className="pane__header">
        <div className="pane__title">
          <h2>甘特图</h2>
          <span className="pane__repo">{repo}</span>
        </div>
        <fieldset className="gantt__zoom" aria-label="甘特图缩放">
          <button
            type="button"
            aria-pressed={zoom === 1}
            className={`view-switcher__tab${zoom === 1 ? " view-switcher__tab--active" : ""}`}
            onClick={() => setZoom(1)}
          >
            1×
          </button>
          <button
            type="button"
            aria-pressed={zoom === 2}
            className={`view-switcher__tab${zoom === 2 ? " view-switcher__tab--active" : ""}`}
            onClick={() => setZoom(2)}
          >
            2×
          </button>
          <button
            type="button"
            aria-pressed={zoom === 4}
            className={`view-switcher__tab${zoom === 4 ? " view-switcher__tab--active" : ""}`}
            onClick={() => setZoom(4)}
          >
            4×
          </button>
        </fieldset>
        <RefreshButton refreshing={loading} disabled={loadingMore} onClick={onRefresh} />
      </div>

      {error ? (
        <div className="board-pane__action-error" role="alert">
          <span>{error}，已保留当前内容。</span>
          <button type="button" onClick={onRefresh}>
            重试
          </button>
        </div>
      ) : null}
      {linksTruncated ? (
        <div className="gantt__notice">提交关联仅扫描了最近 2000 条提交</div>
      ) : null}

      <div className="gantt__scroll">
        <div className="gantt__inner" style={{ width: 240 + scale.width }}>
          <div className="gantt__labels">
            <div className="gantt__labels-head" style={{ height: TICK_AREA_HEIGHT }} />
            {layout.rows.map((row) =>
              row.kind === "group" ? (
                <div
                  key={`g-${row.label}-${row.y}`}
                  className="gantt__group"
                  style={{ height: row.height }}
                >
                  {row.label}
                </div>
              ) : (
                <div
                  key={`i-${row.issue!.number}`}
                  className="gantt__label"
                  style={{ height: row.height }}
                  title={row.label}
                >
                  <span className="gantt__issue-number">#{row.issue!.number}</span>
                  <span className="gantt__issue-title">{row.label}</span>
                </div>
              ),
            )}
          </div>

          <div className="gantt__chart" style={{ width: scale.width }}>
            <svg width={scale.width} height={svgHeight} role="img" aria-label="issue 甘特图">
              {scale.ticks.map((tick) => {
                const x = scale.x(tick.ms);
                return (
                  <g key={tick.ms}>
                    <line
                      x1={x}
                      y1={TICK_AREA_HEIGHT - 6}
                      x2={x}
                      y2={svgHeight}
                      className="gantt__grid"
                    />
                    <text x={x + 4} y={TICK_AREA_HEIGHT - 12} className="gantt__tick">
                      {tick.label}
                    </text>
                  </g>
                );
              })}

              {todayX !== null ? (
                <line
                  x1={todayX}
                  y1={TICK_AREA_HEIGHT - 6}
                  x2={todayX}
                  y2={svgHeight}
                  className="gantt__today"
                />
              ) : null}

              {layout.rows.map((row) => {
                if (row.kind !== "issue" || !row.issue) {
                  return null;
                }
                const issue = row.issue;
                const range = issueTimeRange(issue, now);
                const startX = scale.x(range.startMs);
                const endX = scale.x(range.endMs);
                const width = Math.max(3, endX - startX);
                const centerY = TICK_AREA_HEIGHT + row.y + row.height / 2;
                const closed = issue.state === "closed";

                return (
                  <g key={`bar-${issue.number}`}>
                    <rect
                      x={startX}
                      y={centerY - BAR_HEIGHT / 2}
                      width={width}
                      height={BAR_HEIGHT}
                      rx={BAR_HEIGHT / 2}
                      className={closed ? "gantt__bar gantt__bar--closed" : "gantt__bar gantt__bar--open"}
                    />
                    {range.openEnded ? (
                      <line
                        x1={Math.max(startX, endX - 24)}
                        y1={centerY}
                        x2={endX}
                        y2={centerY}
                        className="gantt__bar-tail"
                      />
                    ) : null}
                    {(commitsByIssue.get(issue.number) ?? []).map((commit) => (
                      <circle
                        key={commit.hash}
                        cx={scale.x(commit.authoredAtMs)}
                        cy={centerY}
                        r={COMMIT_DOT_RADIUS}
                        className="gantt__commit-dot"
                      >
                        <title>{`${commit.hash.slice(0, 7)} ${commit.subject}`}</title>
                      </circle>
                    ))}
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      </div>
    </section>
  );
}
