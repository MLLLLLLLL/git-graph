export interface ParsedRepo {
  owner: string;
  repo: string;
}

function stripRepo(value: string): string {
  return value.replace(/\/+$/, "").replace(/\.git$/, "");
}

export function parseGitHubRemote(url: string): ParsedRepo | null {
  const trimmed = url.trim();
  if (!trimmed) {
    return null;
  }

  const sshShort = /^git@github\.com:([^/]+)\/(.+)$/.exec(trimmed);
  if (sshShort) {
    return { owner: sshShort[1]!, repo: stripRepo(sshShort[2]!) };
  }

  const sshUrl = /^ssh:\/\/git@github\.com\/([^/]+)\/(.+)$/.exec(trimmed);
  if (sshUrl) {
    return { owner: sshUrl[1]!, repo: stripRepo(sshUrl[2]!) };
  }

  const https = /^https?:\/\/github\.com\/([^/]+)\/(.+)$/.exec(trimmed);
  if (https) {
    return { owner: https[1]!, repo: stripRepo(https[2]!) };
  }

  return null;
}
