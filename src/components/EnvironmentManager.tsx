import { useEffect, useState } from "react";
import {
  createEnvironment,
  deleteEnvironment,
  testEnvironmentConnection,
} from "../api";
import type { Environment } from "../types";

export function EnvironmentManager({
  environments,
  wslSupported,
  wslAvailable,
  onClose,
  onChanged,
}: {
  environments: Environment[];
  wslSupported: boolean;
  wslAvailable: boolean;
  onClose: () => void;
  onChanged: () => Promise<void>;
}) {
  const [label, setLabel] = useState("");
  const [user, setUser] = useState("");
  const [host, setHost] = useState("");
  const [port, setPort] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const sshEnvironments = environments.filter((env) => env.kind === "ssh");

  async function handleAdd() {
    if (!user.trim() || !host.trim() || busy) {
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const portValue = port.trim() ? Number(port.trim()) : null;
      if (
        portValue !== null &&
        (!Number.isInteger(portValue) || portValue < 1 || portValue > 65535)
      ) {
        throw new Error("端口需要是 1 到 65535 之间的整数");
      }
      const created = await createEnvironment({
        label: label.trim() || undefined,
        user: user.trim(),
        host: host.trim(),
        port: portValue,
      });
      await onChanged();
      setLabel("");
      setUser("");
      setHost("");
      setPort("");
      setNotice(`已保存 ${created.label}，正在测试连接…`);
      try {
        await testEnvironmentConnection(created.id);
        setNotice(`已保存 ${created.label}，连接测试通过`);
      } catch (caught) {
        setNotice(`已保存 ${created.label}`);
        setError(`连接测试失败：${caught instanceof Error ? caught.message : String(caught)}`);
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(false);
    }
  }

  async function handleTest(id: string) {
    if (testingId || deletingId || busy) return;
    setTestingId(id);
    setError(null);
    setNotice(null);
    try {
      await testEnvironmentConnection(id);
      setNotice("连接成功，目标环境可以执行 git");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setTestingId(null);
    }
  }

  async function handleDelete(environment: Environment) {
    if (deletingId || testingId || busy) return;
    if (
      !window.confirm(
        `删除 SSH 环境「${environment.label}」？只删除保存的连接，不会影响远程仓库。`,
      )
    ) {
      return;
    }
    setDeletingId(environment.id);
    setError(null);
    setNotice(null);
    try {
      await deleteEnvironment(environment.id);
      await onChanged();
      setNotice(`已删除 ${environment.label}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="env-manager" role="dialog" aria-label="管理环境">
      <div className="env-manager__head">
        <strong>环境</strong>
        <button
          type="button"
          className="icon-button"
          onClick={onClose}
          title="关闭"
          aria-label="关闭环境管理"
        >
          ×
        </button>
      </div>

      <div className="env-manager__section">
        <div className="env-manager__label">本机</div>
        <p className="env-manager__hint">运行本服务的这台机器，始终可用。</p>
      </div>

      <div className="env-manager__section">
        <div className="env-manager__label">WSL</div>
        {!wslSupported ? (
          <p className="env-manager__hint">当前系统不是 Windows，不需要 WSL 环境。</p>
        ) : !wslAvailable ? (
          <p className="env-manager__hint">
            未检测到 WSL。需要的话先在 Windows 上安装并初始化一个发行版。
          </p>
        ) : (
          <p className="env-manager__hint">已自动发现本机安装的 WSL 发行版，无需手动添加。</p>
        )}
      </div>

      <div className="env-manager__section">
        <div className="env-manager__label">SSH 主机</div>
        {sshEnvironments.length === 0 ? (
          <p className="env-manager__hint">还没有保存的 SSH 主机。</p>
        ) : (
          <ul className="env-manager__list">
            {sshEnvironments.map((env) => (
              <li key={env.id} className="env-manager__item">
                <span className="env-manager__item-name">{env.label}</span>
                <span className="env-manager__item-actions">
                  <button
                    type="button"
                    className="env-manager__link"
                    disabled={busy || testingId !== null || deletingId !== null}
                    onClick={() => void handleTest(env.id)}
                  >
                    {testingId === env.id ? "测试中…" : "测试"}
                  </button>
                  <button
                    type="button"
                    className="env-manager__link env-manager__link--danger"
                    disabled={busy || testingId !== null || deletingId !== null}
                    onClick={() => void handleDelete(env)}
                  >
                    {deletingId === env.id ? "删除中…" : "删除"}
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}

        <form
          className="env-manager__form"
          onSubmit={(event) => {
            event.preventDefault();
            void handleAdd();
          }}
        >
          <label className="env-manager__field">
            <span>用户</span>
            <input
              className="app__input"
              value={user}
              onChange={(event) => setUser(event.target.value)}
              placeholder="root"
              spellCheck={false}
            />
          </label>
          <label className="env-manager__field">
            <span>主机</span>
            <input
              className="app__input"
              value={host}
              onChange={(event) => setHost(event.target.value)}
              placeholder="127.0.0.1 或 vps.example.com"
              spellCheck={false}
            />
          </label>
          <label className="env-manager__field">
            <span>端口</span>
            <input
              className="app__input"
              value={port}
              onChange={(event) => setPort(event.target.value)}
              placeholder="22"
              type="number"
              min={1}
              max={65535}
              inputMode="numeric"
              spellCheck={false}
            />
          </label>
          <label className="env-manager__field">
            <span>备注名</span>
            <input
              className="app__input"
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              placeholder="可选，例如 生产 VPS"
            />
          </label>
          <button
            type="submit"
            className="app__open"
            disabled={busy || testingId !== null || deletingId !== null || !user.trim() || !host.trim()}
          >
            {busy ? "保存并测试中…" : "添加"}
          </button>
        </form>

        <p className="env-manager__hint">
          只支持免密登录。请先确认 <code>ssh {user || "user"}@{host || "host"}</code>{" "}
          能直接进入；保存后会自动测试连接。
        </p>
      </div>

      {notice ? (
        <div className="env-manager__notice" role="status">
          {notice}
        </div>
      ) : null}
      {error ? (
        <div className="env-manager__error" role="alert">
          {error}
        </div>
      ) : null}
    </div>
  );
}
