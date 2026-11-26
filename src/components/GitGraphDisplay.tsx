import type { GitCommitGraphRef } from "../types";
import { BranchIcon, TagIcon } from "./icons";

export function getShortHash(hash: string): string {
  return hash.slice(0, 7);
}

export function formatCommitTime(timestampMs: number | null, locale = "zh-CN"): string {
  if (!timestampMs) {
    return "";
  }

  return new Intl.DateTimeFormat(locale, {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(timestampMs));
}

function RefIcon({ kind, className }: { kind: GitCommitGraphRef["kind"]; className?: string }) {
  return kind === "tag" ? <TagIcon className={className} /> : <BranchIcon className={className} />;
}

export function RefChip({ commitHash, refItem }: { commitHash: string; refItem: GitCommitGraphRef }) {
  return (
    <span
      key={`${commitHash}:${refItem.name}`}
      className={`ref-chip ref-chip--${refItem.kind}`}
      title={refItem.name}
    >
      <RefIcon kind={refItem.kind} className="ref-chip__icon" />
      <span className="ref-chip__name">{refItem.name}</span>
    </span>
  );
}
