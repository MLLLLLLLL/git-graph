const TOKEN_QUERY_PARAM = "gitGraphToken";
const TOKEN_STORAGE_KEY = "git-graph-access-token";

let cachedToken: string | null | undefined;

function readAccessToken(): string | null {
  if (typeof window === "undefined") {
    return null;
  }
  if (cachedToken !== undefined) {
    return cachedToken;
  }

  let token: string | null = null;
  try {
    const url = new URL(window.location.href);
    token = url.searchParams.get(TOKEN_QUERY_PARAM)?.trim() || null;
    if (token) {
      try {
        sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
      } catch {
        // 内存中的令牌仍可供当前页面使用。
      }
      url.searchParams.delete(TOKEN_QUERY_PARAM);
      window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
    }
  } catch {
    // 非浏览器环境或受限环境不携带访问令牌。
  }

  if (!token) {
    try {
      token = sessionStorage.getItem(TOKEN_STORAGE_KEY)?.trim() || null;
    } catch {
      token = null;
    }
  }
  cachedToken = token;
  return token;
}

export function withAccessToken(init: RequestInit = {}): RequestInit {
  const token = readAccessToken();
  if (!token) {
    return init;
  }
  const headers = new Headers(init.headers);
  headers.set("X-Git-Graph-Token", token);
  return { ...init, headers };
}
