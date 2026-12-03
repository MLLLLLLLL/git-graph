import type { DragEvent } from "react";
import type { GhIssue } from "../typesGithub";

export function IssueCard({
  issue,
  pending,
  onDragStart,
  onDragEnd,
  onSelect,
}: {
  issue: GhIssue;
  pending: boolean;
  onDragStart: (event: DragEvent<HTMLDivElement>, issue: GhIssue) => void;
  onDragEnd: () => void;
  onSelect: (issueNumber: number) => void;
}) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: 卡片内部是多段块级布局，换成 button 会限制可嵌套元素，这里用 role 加键盘处理替代。
    <div
      className={`issue-card${pending ? " issue-card--pending" : ""}`}
      draggable={!pending}
      role="button"
      tabIndex={0}
      aria-busy={pending}
      onDragStart={(event) => onDragStart(event, issue)}
      onDragEnd={onDragEnd}
      onClick={() => onSelect(issue.number)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect(issue.number);
        }
      }}
      title={issue.title}
    >
      <div className="issue-card__title">{issue.title}</div>
      <div className="issue-card__meta">
        <span className="issue-card__number">#{issue.number}</span>
        {issue.milestone ? (
          <span className="issue-card__milestone">{issue.milestone.title}</span>
        ) : null}
        {pending ? <span className="issue-card__pending">保存中…</span> : null}
      </div>
      {issue.labels.length > 0 ? (
        <div className="issue-card__labels">
          {issue.labels.slice(0, 4).map((label) => (
            <span
              key={label.name}
              className="issue-card__label"
              style={{ borderColor: `#${label.color}` }}
            >
              {label.name}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}
