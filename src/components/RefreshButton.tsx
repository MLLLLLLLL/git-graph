import { RefreshIcon } from "./icons";

export function RefreshButton({
  refreshing = false,
  disabled = false,
  onClick,
}: {
  refreshing?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  const label = refreshing ? "正在刷新" : "刷新";
  return (
    <button
      type="button"
      className={`icon-button${refreshing ? " icon-button--spin" : ""}`}
      disabled={disabled || refreshing}
      title={label}
      aria-label={label}
      onClick={onClick}
    >
      <RefreshIcon className="icon-button__icon" />
    </button>
  );
}
