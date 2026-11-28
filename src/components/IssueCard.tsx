import type { DragEvent } from "react";
import type { GhIssue } from "../typesGithub";

export function IssueCard({
  issue,
  onDragStart,
  onDragEnd,
  onSelect,
}: {
  issue: GhIssue;
  onDragStart: (event: DragEvent<HTMLDivElement>, issue: GhIssue) => void;
  onDragEnd: () => void;
  onSelect: (issueNumber: number) => void;
}) {
  return (
    <div
      className="issue-card"
      draggable
      onDragStart={(event) => onDragStart(event, issue)}
      onDragEnd={onDragEnd}
      onClick={() => onSelect(issue.number)}
      title={issue.title}
    >
      <div className="issue-card__title">{issue.title}</div>
      <div className="issue-card__meta">
        <span className="issue-card__number">#{issue.number}</span>
        {issue.milestone ? (
          <span className="issue-card__milestone">{issue.milestone.title}</span>
        ) : null}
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
