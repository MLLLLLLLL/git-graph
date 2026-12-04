// @vitest-environment jsdom

import { describe, expect, it } from "vitest";
import { withAccessToken } from "./accessToken";

describe("原生版访问令牌", () => {
  it("从启动 URL 读取令牌、保存到会话并清理地址栏", () => {
    window.history.replaceState(null, "", "/?gitGraphToken=secret&view=graph");
    sessionStorage.clear();

    const init = withAccessToken({ method: "GET" });

    expect(new Headers(init.headers).get("X-Git-Graph-Token")).toBe("secret");
    expect(sessionStorage.getItem("git-graph-access-token")).toBe("secret");
    expect(window.location.search).toBe("?view=graph");
    expect(new Headers(withAccessToken().headers).get("X-Git-Graph-Token")).toBe("secret");
  });
});
