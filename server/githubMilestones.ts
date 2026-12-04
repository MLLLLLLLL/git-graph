import type { GhMilestone } from "../src/typesGithub";
import { runGhApi, runGhText, GitHubError } from "./githubCli";
import { listAllPages } from "./githubPagination";
import type { Environment } from "./executor";

interface RawMilestone {
  number: number;
  title: string;
  state: "open" | "closed";
  due_on: string | null;
  description: string | null;
}

function toMilestone(raw: RawMilestone): GhMilestone {
  return {
    number: raw.number,
    title: raw.title,
    state: raw.state,
    dueOn: raw.due_on,
    description: raw.description,
  };
}

export async function listMilestones(repo: string, env: Environment): Promise<GhMilestone[]> {
  const raw = await listAllPages<RawMilestone>(env, `repos/${repo}/milestones?state=all`);
  return raw.map(toMilestone);
}

export interface CreateMilestoneInput {
  title: string;
  dueOn?: string;
  description?: string;
}

export async function createMilestone(
  repo: string,
  env: Environment,
  input: CreateMilestoneInput,
): Promise<GhMilestone> {
  const title = input.title.trim();
  if (!title) {
    throw new GitHubError("里程碑标题不能为空", 400);
  }

  const args = [`repos/${repo}/milestones`, "--method", "POST", "-f", `title=${title}`];
  if (input.dueOn?.trim()) {
    args.push("-f", `due_on=${input.dueOn.trim()}`);
  }
  if (input.description?.trim()) {
    args.push("-f", `description=${input.description.trim()}`);
  }

  return toMilestone(await runGhApi<RawMilestone>(env, args));
}

export interface UpdateMilestoneInput {
  title?: string;
  dueOn?: string;
  description?: string;
  state?: "open" | "closed";
}

export async function updateMilestone(
  repo: string,
  env: Environment,
  milestoneNumber: number,
  patch: UpdateMilestoneInput,
): Promise<GhMilestone> {
  const args = [`repos/${repo}/milestones/${milestoneNumber}`, "--method", "PATCH"];

  if (patch.title?.trim()) {
    args.push("-f", `title=${patch.title.trim()}`);
  }
  if (patch.dueOn?.trim()) {
    args.push("-f", `due_on=${patch.dueOn.trim()}`);
  }
  if (patch.description !== undefined) {
    args.push("-f", `description=${patch.description}`);
  }
  if (patch.state) {
    args.push("-f", `state=${patch.state}`);
  }

  return toMilestone(await runGhApi<RawMilestone>(env, args));
}

export async function deleteMilestone(
  repo: string,
  env: Environment,
  milestoneNumber: number,
): Promise<void> {
  await runGhText(env, [`repos/${repo}/milestones/${milestoneNumber}`, "--method", "DELETE"]);
}
