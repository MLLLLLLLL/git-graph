import { useMemo, useState } from "react";
import { createStatusStrategy, type StatusSource } from "../board/statusStrategy";
import { useIssues } from "../hooks/useIssues";
import { BoardColumn } from "./BoardColumn";

const SOURCE_OPTIONS: Array<{ id: string; label: string; source: StatusSource }> = [
  { id: "label", label: "按标签", source: { kind: "label", prefix: "status:" } },
  { id: "state", label: "按开关状态", source: { kind: "state" } },
];

export function BoardPane({
  repo,
  onRepoChange,
}: {
  repo: string;
  onRepoChange: (next: string) => void;
}) {
  const [repoInput, setRepoInput] = useState(repo);
  const [sourceId, setSourceId] = useState("label");
  const { issues, loading, error, reload } = useIssues(repo);

  const source = SOURCE_OPTIONS.find((item) => item.id === sourceId)!.source;
  const strategy = useMemo(() => createStatusStrategy(source), [source]);

  const grouped = useMemo(() => {
    const map = new Map<string, typeof issues>();
    for (const column of strategy.columns) {
      map.set(column.id, []);
    }
    for (const issue of issues) {
      const columnId = strategy.columnOf(issue);
      const bucket = map.get(columnId);
      if (bucket) {
        bucket.push(issue);
      }
    }
    return map;
  }, [issues, strategy]);

  return (
    <section className="pane board-pane">
      <div className="pane__header">
        <form
          className="board-pane__repo"
          onSubmit={(event) => {
            event.preventDefault();
            onRepoChange(repoInput.trim());
          }}
        >
          <input
            className="app__input"
            value={repoInput}
            onChange={(event) => setRepoInput(event.target.value)}
            placeholder="owner/repo，例如 zai-org/ZCode"
            spellCheck={false}
          />
          <button type="submit" className="app__open">
            加载
          </button>
        </form>
        <div className="board-pane__source">
          {SOURCE_OPTIONS.map((option) => (
            <button
              key={option.id}
              type="button"
              className={`view-switcher__tab${sourceId === option.id ? " view-switcher__tab--active" : ""}`}
              onClick={() => setSourceId(option.id)}
            >
              {option.label}
            </button>
          ))}
        </div>
        <button type="button" className="icon-button" onClick={() => void reload()} title="刷新">
          刷新
        </button>
      </div>

      {error ? (
        <div className="board-pane__message">{error}</div>
      ) : loading ? (
        <div className="board-pane__message">正在读取 issue…</div>
      ) : issues.length === 0 ? (
        <div className="board-pane__message">这个仓库还没有 issue</div>
      ) : (
        <div className="board-pane__columns">
          {strategy.columns.map((column) => (
            <BoardColumn
              key={column.id}
              column={column}
              issues={grouped.get(column.id) ?? []}
              isDropTarget={false}
              onDragOver={() => {}}
              onDragLeave={() => {}}
              onDrop={() => {}}
              onCardDragStart={() => {}}
            />
          ))}
        </div>
      )}
    </section>
  );
}
