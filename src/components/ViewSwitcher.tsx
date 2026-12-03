import type { KeyboardEvent } from "react";

export type AppView = "graph" | "board" | "gantt";

const OPTIONS: Array<{ id: AppView; label: string }> = [
  { id: "graph", label: "图谱" },
  { id: "board", label: "看板" },
  { id: "gantt", label: "甘特" },
];

export function ViewSwitcher({
  value,
  onChange,
}: {
  value: AppView;
  onChange: (next: AppView) => void;
}) {
  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const current = OPTIONS.findIndex((option) => option.id === value);
    let next: number | null = null;
    if (event.key === "ArrowRight") next = (current + 1) % OPTIONS.length;
    if (event.key === "ArrowLeft") next = (current - 1 + OPTIONS.length) % OPTIONS.length;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = OPTIONS.length - 1;
    if (next === null) return;
    event.preventDefault();
    onChange(OPTIONS[next]!.id);
    event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
  }

  return (
    <div
      className="view-switcher"
      role="tablist"
      aria-label="视图切换"
      onKeyDown={handleKeyDown}
    >
      {OPTIONS.map((option) => (
        <button
          key={option.id}
          id={`view-tab-${option.id}`}
          type="button"
          role="tab"
          aria-selected={value === option.id}
          aria-controls={`view-panel-${option.id}`}
          tabIndex={value === option.id ? 0 : -1}
          className={`view-switcher__tab${value === option.id ? " view-switcher__tab--active" : ""}`}
          onClick={() => onChange(option.id)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
