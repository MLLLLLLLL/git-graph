import type { Environment } from "../types";

export function EnvironmentPicker({
  environments,
  value,
  onChange,
  onManage,
}: {
  environments: Environment[];
  value: string;
  onChange: (id: string) => void;
  onManage: () => void;
}) {
  return (
    <div className="env-picker">
      <select
        className="env-picker__select"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-label="执行环境"
        title="选择在哪台机器上读取仓库"
      >
        {environments.map((env) => (
          <option key={env.id} value={env.id}>
            {env.label}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="env-picker__manage"
        onClick={onManage}
        title="添加或删除环境"
      >
        管理
      </button>
    </div>
  );
}
