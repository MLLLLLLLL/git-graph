import { useEffect, useMemo, useRef, useState } from "react";
import type { DragEvent } from "react";
import {
  fetchProjectBoard,
  fetchProjects,
  patchIssue,
  updateProjectStatus,
} from "../apiGithub";
import { createStatusStrategy, type StatusSource } from "../board/statusStrategy";
import { applyPatchLocally } from "../board/optimistic";
import type { GhIssue, GhProjectBoard, GhProjectSummary } from "../typesGithub";
import { BoardColumn } from "./BoardColumn";
import { IssueComposer } from "./IssueComposer";
import { IssueDetail } from "./IssueDetail";
import { MetadataManager } from "./MetadataManager";
import { RefreshButton } from "./RefreshButton";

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
  updateIssues,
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
  updateIssues: (updater: (current: GhIssue[]) => GhIssue[]) => void;
  reload: () => Promise<void>;
  loadMore: () => Promise<void>;
  onRepoChange: (next: string) => void;
}) {
  const [repoInput, setRepoInput] = useState(repo);
  const [sourceId, setSourceId] = useState("label");
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<{
    message: string;
    undo?: { issueNumber: number; from: string; to: string; sourceId: string };
  } | null>(null);
  const [pendingNumbers, setPendingNumbers] = useState<ReadonlySet<number>>(new Set());
  const [selectedNumber, setSelectedNumber] = useState<number | null>(null);
  const [metadataOpen, setMetadataOpen] = useState(false);
  const dragRef = useRef<{ number: number; from: string } | null>(null);
  const pendingRef = useRef<Set<number>>(new Set());
  const actionGenerationRef = useRef(0);
  const mountedRef = useRef(false);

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
          list.some((project) => project.id === current)
            ? current
            : list.length === 1
              ? list[0]!.id
              : "",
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

    void fetchProjectBoard(env, selectedProjectId, repo)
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
  }, [env, repo, selectedProjectId]);

  const currentIssues = issues;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  function updateCurrentIssues(updater: (current: GhIssue[]) => GhIssue[]) {
    if (mountedRef.current) {
      updateIssues(updater);
    }
  }

  function markPending(issueNumber: number, pending: boolean) {
    if (!mountedRef.current) {
      return;
    }
    if (pending) {
      pendingRef.current.add(issueNumber);
    } else {
      pendingRef.current.delete(issueNumber);
    }
    setPendingNumbers((current) => {
      const next = new Set(current);
      if (pending) {
        next.add(issueNumber);
      } else {
        next.delete(issueNumber);
      }
      return next;
    });
  }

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
    const dragging = dragRef.current;
    if (
      !dragging ||
      dragging.from === columnId ||
      pendingRef.current.has(dragging.number) ||
      (strategy?.kind === "project" && columnId === "none")
    ) {
      event.dataTransfer.dropEffect = "none";
      setDropTarget(null);
      return;
    }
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
    const actionGeneration = ++actionGenerationRef.current;

    if (strategy.kind === "project") {
      if (!projectBoard || columnId === "none") {
        return;
      }
      // 项目模式不产出 issue patch，直接走 GraphQL mutation，并先本地占位。
      const previous =
        projectOverride.get(dragging.number) ??
        projectBoard.items[dragging.number]?.optionId ??
        null;
      markPending(dragging.number, true);
      setActionError(null);
      setActionNotice(null);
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
        if (actionGeneration === actionGenerationRef.current) {
          setActionNotice({
            message: `已将 #${dragging.number} 移到「${strategy.columns.find((column) => column.id === columnId)?.title ?? columnId}」`,
            undo:
              dragging.from === "none"
                ? undefined
                : {
                    issueNumber: dragging.number,
                    from: dragging.from,
                    to: columnId,
                    sourceId,
                  },
          });
        }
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
        if (actionGeneration === actionGenerationRef.current) {
          setActionError(error instanceof Error ? error.message : String(error));
        }
      } finally {
        markPending(dragging.number, false);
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
    const optimisticTarget = optimistic.find((issue) => issue.number === dragging.number)!;
    updateCurrentIssues(() => optimistic);
    markPending(dragging.number, true);
    setActionError(null);
    setActionNotice(null);

    try {
      const updated = await patchIssue(repo, env, dragging.number, patch);
      updateCurrentIssues((current) =>
        current.map((issue) => (issue.number === updated.number ? updated : issue)),
      );
      if (actionGeneration === actionGenerationRef.current) {
        setActionNotice({
          message: `已将 #${dragging.number} 移到「${strategy.columns.find((column) => column.id === columnId)?.title ?? columnId}」`,
          undo: {
            issueNumber: dragging.number,
            from: dragging.from,
            to: columnId,
            sourceId,
          },
        });
      }
    } catch (error) {
      updateCurrentIssues((current) =>
        current.map((issue) =>
          issue.number === dragging.number && issue === optimisticTarget ? original : issue,
        ),
      );
      if (actionGeneration === actionGenerationRef.current) {
        setActionError(error instanceof Error ? error.message : String(error));
      }
    } finally {
      markPending(dragging.number, false);
    }
  }

  async function handleUndo() {
    const undo = actionNotice?.undo;
    if (
      !undo ||
      undo.sourceId !== sourceId ||
      !strategy ||
      pendingRef.current.has(undo.issueNumber)
    ) {
      return;
    }

    const actionGeneration = ++actionGenerationRef.current;
    setActionNotice(null);
    setActionError(null);
    markPending(undo.issueNumber, true);

    if (strategy.kind === "project") {
      if (!projectBoard || undo.from === "none") {
        markPending(undo.issueNumber, false);
        return;
      }
      setProjectOverride((current) => new Map(current).set(undo.issueNumber, undo.from));
      try {
        await updateProjectStatus(
          repo,
          env,
          projectBoard.projectId,
          undo.issueNumber,
          projectBoard.fieldId,
          undo.from,
        );
        if (actionGeneration === actionGenerationRef.current) {
          setActionNotice({ message: `已撤销 #${undo.issueNumber} 的移动` });
        }
      } catch (error) {
        setProjectOverride((current) => new Map(current).set(undo.issueNumber, undo.to));
        if (actionGeneration === actionGenerationRef.current) {
          setActionError(`撤销失败：${error instanceof Error ? error.message : String(error)}`);
        }
      } finally {
        markPending(undo.issueNumber, false);
      }
      return;
    }

    const target = currentIssues.find((issue) => issue.number === undo.issueNumber);
    if (!target) {
      markPending(undo.issueNumber, false);
      return;
    }
    const patch = strategy.patchFor(target, undo.from);
    const optimistic = applyPatchLocally(currentIssues, undo.issueNumber, patch);
    const optimisticTarget = optimistic.find((issue) => issue.number === undo.issueNumber)!;
    updateCurrentIssues(() => optimistic);
    try {
      const updated = await patchIssue(repo, env, undo.issueNumber, patch);
      updateCurrentIssues((current) =>
        current.map((issue) => (issue.number === updated.number ? updated : issue)),
      );
      if (actionGeneration === actionGenerationRef.current) {
        setActionNotice({ message: `已撤销 #${undo.issueNumber} 的移动` });
      }
    } catch (error) {
      updateCurrentIssues((current) =>
        current.map((issue) =>
          issue.number === undo.issueNumber && issue === optimisticTarget ? target : issue,
        ),
      );
      if (actionGeneration === actionGenerationRef.current) {
        setActionError(`撤销失败：${error instanceof Error ? error.message : String(error)}`);
      }
    } finally {
      markPending(undo.issueNumber, false);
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
            aria-label="GitHub 仓库"
            spellCheck={false}
          />
          <button type="submit" className="app__open" disabled={loading}>
            {loading && issues.length === 0 ? "加载中…" : "加载"}
          </button>
        </form>
        <fieldset className="board-pane__source" aria-label="看板分列方式">
          {SOURCE_OPTIONS.map((option) => (
            <button
              key={option.id}
              type="button"
              aria-pressed={sourceId === option.id}
              className={`view-switcher__tab${sourceId === option.id ? " view-switcher__tab--active" : ""}`}
              onClick={() => {
                actionGenerationRef.current += 1;
                setActionError(null);
                setActionNotice(null);
                setSourceId(option.id);
              }}
            >
              {option.label}
            </button>
          ))}
        </fieldset>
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
        <RefreshButton
          refreshing={loading && issues.length > 0}
          disabled={!repo.trim() || loadingMore || (loading && issues.length === 0)}
          onClick={() => void reload()}
        />
      </div>

      {metadataOpen ? (
        <MetadataManager repo={repo} env={env} onClose={() => setMetadataOpen(false)} />
      ) : null}

      {repo.trim() ? (
        <IssueComposer
          key={`${env}:${repo}`}
          repo={repo}
          env={env}
          onCreated={(issue) => {
            actionGenerationRef.current += 1;
            setActionError(null);
            setActionNotice({ message: `已创建 issue #${issue.number}` });
            void reload();
          }}
        />
      ) : null}

      {actionNotice ? (
        <div className="board-pane__action-notice" role="status">
          <span>{actionNotice.message}</span>
          {actionNotice.undo ? (
            <button type="button" onClick={() => void handleUndo()}>
              撤销
            </button>
          ) : null}
          <button type="button" aria-label="关闭提示" onClick={() => setActionNotice(null)}>
            ×
          </button>
        </div>
      ) : null}
      {actionError ? (
        <div className="board-pane__action-error" role="alert">
          {actionError}
        </div>
      ) : null}
      {error && currentIssues.length > 0 ? (
        <div className="board-pane__action-error" role="alert">
          <span>{error}，已保留当前内容。</span>
          <button type="button" onClick={() => void (hasMore ? loadMore() : reload())}>
            重试
          </button>
        </div>
      ) : null}

      {!repo.trim() ? (
        <div className="board-pane__message">输入 owner/repo 后加载 issue</div>
      ) : error && currentIssues.length === 0 ? (
        <div className="board-pane__message board-pane__message--error" role="alert">
          <span>{error}</span>
          <button type="button" className="app__open" onClick={() => void reload()}>
            重试
          </button>
        </div>
      ) : loading && currentIssues.length === 0 ? (
        <div className="board-pane__message" role="status">
          正在读取 issue…
        </div>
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
                pendingNumbers={pendingNumbers}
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

