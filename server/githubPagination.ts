import type { Environment } from "./executor";
import { runGhApi } from "./githubCli";

export async function listAllPages<T>(env: Environment, endpoint: string): Promise<T[]> {
  const items: T[] = [];
  const separator = endpoint.includes("?") ? "&" : "?";

  for (let page = 1; ; page++) {
    const raw = await runGhApi<T[]>(env, [
      `${endpoint}${separator}per_page=100&page=${page}`,
    ]);
    items.push(...raw);
    if (raw.length < 100) {
      return items;
    }
  }
}
