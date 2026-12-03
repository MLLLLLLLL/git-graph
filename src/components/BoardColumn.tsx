import type { DragEvent } from "react";
import type { GhIssue } from "../typesGithub";
import type { BoardColumn as BoardColumnModel } from "../board/statusStrategy";
import { IssueCard } from "./IssueCard";

export function BoardColumn({
  column,
  issues,
  isDropTarget,
  pendingNumbers,
  onDragOver,
  onDragLeave,
  onDrop,
  onCardDragStart,
  onCardDragEnd,
  onSelectIssue,
}: {
  column: BoardColumnModel;
  issues: GhIssue[];
  isDropTarget: boolean;
  pendingNumbers: ReadonlySet<number>;
  onDragOver: (event: DragEvent<HTMLDivElement>, columnId: string) => void;
  onDragLeave: () => void;
  onDrop: (event: DragEvent<HTMLDivElement>, columnId: string) => void;
  onCardDragStart: (event: DragEvent<HTMLDivElement>, issue: GhIssue) => void;
  onCardDragEnd: () => void;
  onSelectIssue: (issueNumber: number) => void;
}) {
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: 这是拖拽落区，交互方式是拖放而不是点击。
    <div
      className={`board-column${isDropTarget ? " board-column--over" : ""}`}
      onDragOver={(event) => onDragOver(event, column.id)}
      onDragLeave={onDragLeave}
      onDrop={(event) => onDrop(event, column.id)}
    >
      <div className="board-column__head">
        <span>{column.title}</span>
        <span className="board-column__count">{issues.length}</span>
      </div>
      <div className="board-column__body">
        {issues.map((issue) => (
          <IssueCard
            key={issue.number}
            issue={issue}
            pending={pendingNumbers.has(issue.number)}
            onDragStart={onCardDragStart}
            onDragEnd={onCardDragEnd}
            onSelect={onSelectIssue}
          />
        ))}
      </div>
    </div>
  );
}
