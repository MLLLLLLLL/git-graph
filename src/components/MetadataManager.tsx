import { useCallback, useEffect, useState } from "react";
import {
  createLabel,
  createMilestone,
  deleteLabel,
  deleteMilestone,
  fetchLabels,
  fetchMilestones,
  updateMilestone,
} from "../apiGithub";
import type { GhLabel, GhMilestone } from "../typesGithub";

function formatDue(dueOn: string | null): string {
  if (!dueOn) {
    return "无截止日";
  }
  return dueOn.slice(0, 10);
}

export function MetadataManager({
  repo,
  env,
  onClose,
}: {
  repo: string;
  env: string;
  onClose: () => void;
}) {
  const [labels, setLabels] = useState<GhLabel[]>([]);
  const [milestones, setMilestones] = useState<GhMilestone[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [labelName, setLabelName] = useState("");
  const [labelColor, setLabelColor] = useState("#7aa2f7");
  const [labelDesc, setLabelDesc] = useState("");

  const [msTitle, setMsTitle] = useState("");
  const [msDue, setMsDue] = useState("");

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      const [labelList, milestoneList] = await Promise.all([
        fetchLabels(repo, env),
        fetchMilestones(repo, env),
      ]);
      setLabels(labelList);
      setMilestones(milestoneList);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setLoading(false);
    }
  }, [env, repo]);

  useEffect(() => {
    void reload();
  }, [reload]);

  async function handleAddLabel() {
    const name = labelName.trim();
    if (!name || busy) {
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await createLabel(repo, env, {
        name,
        color: labelColor,
        description: labelDesc.trim() || undefined,
      });
      setLabelName("");
      setLabelDesc("");
      setNotice(`已创建标签「${name}」`);
      await reload();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteLabel(name: string) {
    if (!window.confirm(`删除标签「${name}」？它会被从所有 issue 上移除。`)) {
      return;
    }
    setError(null);
    setNotice(null);
    try {
      await deleteLabel(repo, env, name);
      setNotice(`已删除标签「${name}」`);
      await reload();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    }
  }

  async function handleAddMilestone() {
    const title = msTitle.trim();
    if (!title || busy) {
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await createMilestone(repo, env, {
        title,
        dueOn: msDue ? `${msDue}T00:00:00Z` : undefined,
      });
      setMsTitle("");
      setMsDue("");
      setNotice(`已创建里程碑「${title}」`);
      await reload();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleMilestone(milestone: GhMilestone) {
    setError(null);
    setNotice(null);
    try {
      await updateMilestone(repo, env, milestone.number, {
        state: milestone.state === "open" ? "closed" : "open",
      });
      await reload();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    }
  }

  async function handleDeleteMilestone(milestone: GhMilestone) {
    if (!window.confirm(`删除里程碑「${milestone.title}」？关联的 issue 会变成无里程碑。`)) {
      return;
    }
    setError(null);
    setNotice(null);
    try {
      await deleteMilestone(repo, env, milestone.number);
      setNotice(`已删除里程碑「${milestone.title}」`);
      await reload();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    }
  }

  return (
    <div className="env-manager metadata-manager" role="dialog" aria-label="标签与里程碑">
      <div className="env-manager__head">
        <strong>标签与里程碑</strong>
        <button type="button" className="icon-button" onClick={onClose} title="关闭">
          ×
        </button>
      </div>

      <div className="metadata__repo">{repo}</div>

      {loading ? <div className="env-manager__hint">正在读取…</div> : null}

      <div className="env-manager__section">
        <div className="env-manager__label">标签（{labels.length}）</div>
        {labels.length === 0 && !loading ? (
          <p className="env-manager__hint">这个仓库还没有标签。</p>
        ) : (
          <ul className="env-manager__list metadata__list">
            {labels.map((label) => (
              <li key={label.name} className="env-manager__item">
                <span className="metadata__label-name">
                  <span className="metadata__swatch" style={{ background: `#${label.color}` }} />
                  <span className="env-manager__item-name">{label.name}</span>
                </span>
                <button
                  type="button"
                  className="env-manager__link env-manager__link--danger"
                  onClick={() => void handleDeleteLabel(label.name)}
                >
                  删除
                </button>
              </li>
            ))}
          </ul>
        )}

        <form
          className="metadata__form"
          onSubmit={(event) => {
            event.preventDefault();
            void handleAddLabel();
          }}
        >
          <input
            className="app__input"
            value={labelName}
            onChange={(event) => setLabelName(event.target.value)}
            placeholder="标签名，例如 status:todo"
            spellCheck={false}
          />
          <input
            className="metadata__color"
            type="color"
            value={labelColor}
            onChange={(event) => setLabelColor(event.target.value)}
            aria-label="标签颜色"
          />
          <input
            className="app__input"
            value={labelDesc}
            onChange={(event) => setLabelDesc(event.target.value)}
            placeholder="描述（可选）"
          />
          <button type="submit" className="app__open" disabled={busy || !labelName.trim()}>
            添加
          </button>
        </form>
        <p className="env-manager__hint">
          看板按 <code>status:</code> 前缀的标签分列，建议用 <code>status:todo</code> 这类命名。
        </p>
      </div>

      <div className="env-manager__section">
        <div className="env-manager__label">里程碑（{milestones.length}）</div>
        {milestones.length === 0 && !loading ? (
          <p className="env-manager__hint">这个仓库还没有里程碑。</p>
        ) : (
          <ul className="env-manager__list">
            {milestones.map((milestone) => (
              <li key={milestone.number} className="env-manager__item">
                <span className="env-manager__item-name">
                  {milestone.title}
                  <span className="metadata__badge">
                    {milestone.state === "open" ? "进行中" : "已关闭"}
                  </span>
                  <span className="metadata__due">{formatDue(milestone.dueOn)}</span>
                </span>
                <span className="env-manager__item-actions">
                  <button
                    type="button"
                    className="env-manager__link"
                    onClick={() => void handleToggleMilestone(milestone)}
                  >
                    {milestone.state === "open" ? "关闭" : "重开"}
                  </button>
                  <button
                    type="button"
                    className="env-manager__link env-manager__link--danger"
                    onClick={() => void handleDeleteMilestone(milestone)}
                  >
                    删除
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}

        <form
          className="metadata__form metadata__form--milestone"
          onSubmit={(event) => {
            event.preventDefault();
            void handleAddMilestone();
          }}
        >
          <input
            className="app__input"
            value={msTitle}
            onChange={(event) => setMsTitle(event.target.value)}
            placeholder="里程碑标题，例如 v1.0"
          />
          <input
            className="app__input"
            type="date"
            value={msDue}
            onChange={(event) => setMsDue(event.target.value)}
            aria-label="截止日"
          />
          <button type="submit" className="app__open" disabled={busy || !msTitle.trim()}>
            添加
          </button>
        </form>
      </div>

      {notice ? <div className="env-manager__notice">{notice}</div> : null}
      {error ? <div className="env-manager__error">{error}</div> : null}
    </div>
  );
}
