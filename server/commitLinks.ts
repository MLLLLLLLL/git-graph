import type { GhIssueCommitLink } from "../src/typesGithub";
import { runInEnvironment, type Environment } from "./executor";

const MAX_COMMITS = 5000;
const RECORD_SEPARATOR = "\x1e";
const FIELD_SEPARATOR = "\x00";
/** 提交信息里引用 issue 的写法：`fix #12`、`closes #34, #35`。 */
const ISSUE_REFERENCE = /#(\d+)\b/g;

export interface CommitLinkScanResult {
  links: GhIssueCommitLink[];
  truncated: boolean;
}

/**
 * 扫本地仓库的提交信息，找出引用了 issue 编号的提交。
 * 只读一次 git log，不调 GitHub：既不消耗配额，也能离线工作。
 */
export async function scanCommitIssueLinks(
  repoPath: string,
  env: Environment,
  maxCommits: number,
): Promise<CommitLinkScanResult> {
  const limit = Math.min(MAX_COMMITS, Math.max(1, Math.floor(maxCommits)));

  const { stdout } = await runInEnvironment(env, "git", [
    "-C",
    repoPath,
    "log",
    "--all",
    "--date-order",
    `--max-count=${limit}`,
    "--format=%H%x00%at%x00%s%x1e",
  ]);

  const byIssue = new Map<number, GhIssueCommitLink>();
  let scanned = 0;

  for (const record of stdout.split(RECORD_SEPARATOR)) {
    const trimmed = record.trim();
    if (!trimmed) {
      continue;
    }
    scanned += 1;

    const [hash, authoredAt, subject] = trimmed.split(FIELD_SEPARATOR);
    if (!hash || !subject) {
      continue;
    }

    const timestamp = Number.parseInt(authoredAt ?? "", 10);
    for (const match of subject.matchAll(ISSUE_REFERENCE)) {
      const issueNumber = Number.parseInt(match[1]!, 10);
      if (!Number.isFinite(issueNumber)) {
        continue;
      }

      let link = byIssue.get(issueNumber);
      if (!link) {
        link = { issueNumber, commits: [] };
        byIssue.set(issueNumber, link);
      }
      link.commits.push({
        hash,
        authoredAtMs: Number.isNaN(timestamp) ? 0 : timestamp * 1000,
        subject,
      });
    }
  }

  return {
    links: [...byIssue.values()].map((link) => ({
      ...link,
      commits: link.commits.sort((a, b) => a.authoredAtMs - b.authoredAtMs),
    })),
    truncated: scanned >= limit,
  };
}
