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
  return (
    <div className="view-switcher" role="tablist" aria-label="视图切换">
      {OPTIONS.map((option) => (
        <button
          key={option.id}
          type="button"
          role="tab"
          aria-selected={value === option.id}
          className={`view-switcher__tab${value === option.id ? " view-switcher__tab--active" : ""}`}
          onClick={() => onChange(option.id)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
