import { useEffect, useMemo, useRef, useState } from "react";
import type { DragEvent } from "react";
import {
  fetchProjectBoard,
  fetchProjects,
  patchIssue,
  updateProjectStatus,
} from "../apiGithub";
import { createStatusStrategy, type StatusSource } from "../board/statusStrategy";
import type { GhIssue, GhProjectBoard, GhProjectSummary, IssuePatch } from "../typesGithub";
import { BoardColumn } from "./BoardColumn";
import { IssueComposer } from "./IssueComposer";
import { IssueDetail } from "./IssueDetail";
import { MetadataManager } from "./MetadataManager";

const SOURCE_OPTIONS: Array<{ id: string; label: string }> = [
  { id: "label", label: "按标签" },
  { id: "state", label: "按开关状态" },
  { id: "project", label: "按项目状态" },
];

export function BoardPane({
  repo,
  env,
  issues,
  loading,
  loadingMore,
  hasMore,
  error,
  reload,
  loadMore,
  onRepoChange,
}: {
  repo: string;
  env: string;
  issues: GhIssue[];
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  error: string | null;
  reload: () => Promise<void>;
  loadMore: () => Promise<void>;
  onRepoChange: (next: string) => void;
}) {
  const [repoInput, setRepoInput] = useState(repo);
  const [sourceId, setSourceId] = useState("label");
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [issuesOverride, setIssuesOverride] = useState<GhIssue[] | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [selectedNumber, setSelectedNumber] = useState<number | null>(null);
  const [metadataOpen, setMetadataOpen] = useState(false);
  const dragRef = useRef<{ number: number; from: string } | null>(null);
  const pendingRef = useRef<Set<number>>(new Set());

  const [projects, setProjects] = useState<GhProjectSummary[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const [projectBoard, setProjectBoard] = useState<GhProjectBoard | null>(null);
  const [projectOverride, setProjectOverride] = useState<Map<number, string>>(new Map());
  const [projectError, setProjectError] = useState<string | null>(null);
  const [projectLoading, setProjectLoading] = useState(false);

  const source = useMemo<StatusSource | null>(() => {
    if (sourceId === "label") {
      return { kind: "label", prefix: "status:" };
    }
    if (sourceId === "state") {
      return { kind: "state" };
    }
    if (!projectBoard) {
      return null;
    }
    const items = { ...projectBoard.items };
    for (const [number, optionId] of projectOverride) {
      items[number] = {
        itemId: items[number]?.itemId ?? "",
        optionId: optionId === "none" ? null : optionId,
      };
    }
    return {
      kind: "project",
      projectId: projectBoard.projectId,
      fieldId: projectBoard.fieldId,
      options: projectBoard.options,
      items,
    };
  }, [projectBoard, projectOverride, sourceId]);

  const strategy = useMemo(() => (source ? createStatusStrategy(source) : null), [source]);

  useEffect(() => {
    if (sourceId !== "project" || !repo.trim()) {
      setProjects([]);
      setSelectedProjectId("");
      setProjectBoard(null);
      setProjectError(null);
      return;
    }

    let cancelled = false;
    setProjectLoading(true);
    setProjectError(null);

    void fetchProjects(repo, env)
      .then((list) => {
        if (cancelled) return;
        setProjects(list);
        setSelectedProjectId((current) =>
          list.some((project) => project.id === current) ? current : "",
        );
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        setProjectError(caught instanceof Error ? caught.message : String(caught));
      })
      .finally(() => {
        if (!cancelled) {
          setProjectLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [env, repo, sourceId]);

  useEffect(() => {
    if (!selectedProjectId) {
      setProjectBoard(null);
      return;
    }

    let cancelled = false;
    setProjectLoading(true);
    setProjectError(null);

    void fetchProjectBoard(env, selectedProjectId)
      .then((board) => {
        if (cancelled) return;
        setProjectBoard(board);
        setProjectOverride(new Map());
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        setProjectError(caught instanceof Error ? caught.message : String(caught));
        setProjectBoard(null);
      })
      .finally(() => {
        if (!cancelled) {
          setProjectLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [env, selectedProjectId]);

  const currentIssues = issuesOverride ?? issues;

  // biome-ignore lint/correctness/useExhaustiveDependencies: 依赖 issues 是为了在服务端列表变化时清空本地乐观结果，effect 本身不读取它。
  useEffect(() => {
    // 服务端列表变化（刷新 / 切仓库）时丢弃本地乐观结果，以服务端为准。
    setIssuesOverride(null);
  }, [issues]);

  const grouped = useMemo(() => {
    const map = new Map<string, GhIssue[]>();
    if (!strategy) {
      return map;
    }
    for (const column of strategy.columns) {
      map.set(column.id, []);
    }
    for (const issue of currentIssues) {
      const columnId = strategy.columnOf(issue);
      const bucket = map.get(columnId);
      if (bucket) {
        bucket.push(issue);
      }
    }
    return map;
  }, [currentIssues, strategy]);

  function handleCardDragStart(event: DragEvent<HTMLDivElement>, issue: GhIssue) {
    event.dataTransfer.setData("text/plain", String(issue.number));
    event.dataTransfer.effectAllowed = "move";
    dragRef.current = { number: issue.number, from: strategy?.columnOf(issue) ?? "none" };
  }

  function handleCardDragEnd() {
    dragRef.current = null;
    setDropTarget(null);
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>, columnId: string) {
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    setDropTarget(columnId);
  }

  async function handleDrop(event: DragEvent<HTMLDivElement>, columnId: string) {
    event.preventDefault();
    setDropTarget(null);
    const dragging = dragRef.current;
    dragRef.current = null;
    if (!dragging || dragging.from === columnId || pendingRef.current.has(dragging.number)) {
      return;
    }
    // 拖拽被取消后 dragRef 可能残留；用 dataTransfer 校验这次 drop 确实来自该卡片。
    if (event.dataTransfer.getData("text/plain") !== String(dragging.number)) {
      return;
    }
    if (!strategy) {
      return;
    }

    if (strategy.kind === "project") {
      if (!projectBoard || columnId === "none") {
        return;
      }
      // 项目模式不产出 issue patch，直接走 GraphQL mutation，并先本地占位。
      const previous =
        projectOverride.get(dragging.number) ??
        projectBoard.items[dragging.number]?.optionId ??
        null;
      pendingRef.current.add(dragging.number);
      setActionError(null);
      setProjectOverride((current) => new Map(current).set(dragging.number, columnId));

      try {
        await updateProjectStatus(
          repo,
          env,
          projectBoard.projectId,
          dragging.number,
          projectBoard.fieldId,
          columnId,
        );
      } catch (error) {
        setProjectOverride((current) => {
          const next = new Map(current);
          if (previous) {
            next.set(dragging.number, previous);
          } else {
            next.delete(dragging.number);
          }
          return next;
        });
        setActionError(error instanceof Error ? error.message : String(error));
      } finally {
        pendingRef.current.delete(dragging.number);
      }
      return;
    }

    const snapshot = currentIssues;
    const target = snapshot.find((issue) => issue.number === dragging.number);
    if (!target) {
      return;
    }
    const original = target;

    const patch = strategy.patchFor(target, columnId);
    const optimistic = applyPatchLocally(snapshot, dragging.number, patch);
    setIssuesOverride(optimistic);
    pendingRef.current.add(dragging.number);
    setActionError(null);

    try {
      const updated = await patchIssue(repo, env, dragging.number, patch);
      // 成功后保留乐观结果并用服务端返回的数据校正；hook 里的 issues 仍是拖拽前的快照，
      // 立即清掉 override 会让卡片弹回原列，等下次刷新时再由上面的 effect 回落到服务端列表。
      setIssuesOverride((current) =>
        current
          ? current.map((issue) => (issue.number === updated.number ? updated : issue))
          : current,
      );
    } catch (error) {
      // 只回滚这一张卡，避免把其它卡片的乐观结果一起覆盖回旧值；
      // override 已被清空（切仓库 / 刷新）时保持为 null，绝不能回退到旧仓库的 snapshot。
      setIssuesOverride((current) =>
        current
          ? current.map((issue) => (issue.number === dragging.number ? original : issue))
          : null,
      );
      setActionError(error instanceof Error ? error.message : String(error));
    } finally {
      pendingRef.current.delete(dragging.number);
    }
  }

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
        {sourceId === "project" ? (
          <select
            className="env-picker__select"
            value={selectedProjectId}
            onChange={(event) => setSelectedProjectId(event.target.value)}
            disabled={projectLoading || projects.length === 0}
            aria-label="选择项目"
          >
            <option value="">
              {projectLoading ? "读取中…" : projects.length === 0 ? "没有可用项目" : "选择项目…"}
            </option>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.title}
              </option>
            ))}
          </select>
        ) : null}
        <button
          type="button"
          className="env-picker__manage"
          onClick={() => setMetadataOpen(true)}
          disabled={!repo.trim()}
          title="管理标签与里程碑"
        >
          标签/里程碑
        </button>
        <button type="button" className="icon-button" onClick={() => void reload()} title="刷新">
          刷新
        </button>
      </div>

      {metadataOpen ? (
        <MetadataManager repo={repo} env={env} onClose={() => setMetadataOpen(false)} />
      ) : null}

      <IssueComposer
        key={`${env}:${repo}`}
        repo={repo}
        env={env}
        onCreated={() => {
          // 新建后丢弃本地拖拽结果，重新从服务端拉一遍列表（新 issue 默认在最前）。
          setIssuesOverride(null);
          void reload();
        }}
      />

      {actionError ? <div className="board-pane__action-error">{actionError}</div> : null}

      {!repo.trim() ? (
        <div className="board-pane__message">输入 owner/repo 后加载 issue</div>
      ) : error ? (
        <div className="board-pane__message">{error}</div>
      ) : loading ? (
        <div className="board-pane__message">正在读取 issue…</div>
      ) : issues.length === 0 ? (
        <div className="board-pane__message">这个仓库还没有 issue</div>
      ) : !strategy ? (
        <div className="board-pane__message">
          {projectError ?? (projectLoading ? "正在读取项目…" : "请选择要显示的项目")}
        </div>
      ) : (
        <div className="board-pane__body">
          <div className="board-pane__columns">
            {strategy.columns.map((column) => (
              <BoardColumn
                key={column.id}
                column={column}
                issues={grouped.get(column.id) ?? []}
                isDropTarget={dropTarget === column.id}
                onDragOver={handleDragOver}
                onDragLeave={() => setDropTarget(null)}
                onDrop={(event, id) => void handleDrop(event, id)}
                onCardDragStart={handleCardDragStart}
                onCardDragEnd={handleCardDragEnd}
                onSelectIssue={setSelectedNumber}
              />
            ))}
          </div>
          {selectedNumber !== null ? (
            <IssueDetail
              repo={repo}
              env={env}
              issueNumber={selectedNumber}
              onClose={() => setSelectedNumber(null)}
            />
          ) : null}
        </div>
      )}

      {hasMore && !error ? (
        <div className="board-pane__load-more">
          <button type="button" disabled={loadingMore} onClick={() => void loadMore()}>
            {loadingMore ? "加载中…" : `加载更多（已显示 ${currentIssues.length} 条）`}
          </button>
        </div>
      ) : null}
    </section>
  );
}

function applyPatchLocally(issues: GhIssue[], issueNumber: number, patch: IssuePatch): GhIssue[] {
  return issues.map((issue) => {
    if (issue.number !== issueNumber) {
      return issue;
    }
    // 合并后的标签与状态已经能让 strategy.columnOf 归到目标列，不需要额外分支。
    const labels = issue.labels
      .filter((label) => !(patch.removeLabels ?? []).includes(label.name))
      .concat(
        (patch.addLabels ?? []).map((name) => ({ name, color: "888888", description: null })),
      );
    const state = patch.state ?? issue.state;
    return {
      ...issue,
      labels,
      state,
      closedAt: state === "closed" ? (issue.closedAt ?? new Date().toISOString()) : null,
    };
  });
}
