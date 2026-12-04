import type { GhLabel } from "../src/typesGithub";
import { runGhApi, runGhText, GitHubError } from "./githubCli";
import { listAllPages } from "./githubPagination";
import type { Environment } from "./executor";

interface RawLabel {
  name: string;
  color: string;
  description: string | null;
}

function toLabel(raw: RawLabel): GhLabel {
  return { name: raw.name, color: raw.color, description: raw.description };
}

/** GitHub 只接受 6 位十六进制、不带 # 的颜色。 */
function normalizeColor(value: string): string {
  const color = value.trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(color)) {
    throw new GitHubError("颜色需要是 6 位十六进制，例如 ff8800", 400);
  }
  return color.toLowerCase();
}

export async function listLabels(repo: string, env: Environment): Promise<GhLabel[]> {
  const raw = await listAllPages<RawLabel>(env, `repos/${repo}/labels`);
  return raw.map(toLabel);
}

export interface CreateLabelInput {
  name: string;
  color: string;
  description?: string;
}

export async function createLabel(
  repo: string,
  env: Environment,
  input: CreateLabelInput,
): Promise<GhLabel> {
  const name = input.name.trim();
  if (!name) {
    throw new GitHubError("标签名不能为空", 400);
  }

  const args = [
    `repos/${repo}/labels`,
    "--method",
    "POST",
    "-f",
    `name=${name}`,
    "-f",
    `color=${normalizeColor(input.color)}`,
  ];
  if (input.description?.trim()) {
    args.push("-f", `description=${input.description.trim()}`);
  }

  return toLabel(await runGhApi<RawLabel>(env, args));
}

export interface UpdateLabelInput {
  newName?: string;
  color?: string;
  description?: string;
}

export async function updateLabel(
  repo: string,
  env: Environment,
  name: string,
  patch: UpdateLabelInput,
): Promise<GhLabel> {
  const args = [`repos/${repo}/labels/${encodeURIComponent(name)}`, "--method", "PATCH"];

  if (patch.newName?.trim()) {
    args.push("-f", `new_name=${patch.newName.trim()}`);
  }
  if (patch.color !== undefined) {
    args.push("-f", `color=${normalizeColor(patch.color)}`);
  }
  if (patch.description !== undefined) {
    args.push("-f", `description=${patch.description}`);
  }

  return toLabel(await runGhApi<RawLabel>(env, args));
}

export async function deleteLabel(repo: string, env: Environment, name: string): Promise<void> {
  // DELETE 返回 204 无响应体，用 runGhText 以免走 JSON 解析。
  await runGhText(env, [`repos/${repo}/labels/${encodeURIComponent(name)}`, "--method", "DELETE"]);
}
