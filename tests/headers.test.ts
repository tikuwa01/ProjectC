// 配信のヘッダ(public/_headers、SPEC.md 6章 Q-42)と 404 ページ(Q-45)の設定の確かめ

import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/** _headers を「パスの規則 → 見出しの一覧」に読む(Cloudflare の書き方: 規則の行のあとに、字下げした「名前: 値」) */
function parseHeaders(text: string): Map<string, Map<string, string>> {
  const rules = new Map<string, Map<string, string>>();
  let current: Map<string, string> | null = null;
  for (const line of text.split("\n")) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    if (/^\s/.test(line)) {
      const i = line.indexOf(":");
      current!.set(line.slice(0, i).trim().toLowerCase(), line.slice(i + 1).trim());
    } else {
      current = new Map();
      rules.set(line.trim(), current);
    }
  }
  return rules;
}

const rules = parseHeaders(readFileSync("public/_headers", "utf8"));
const envUrl = /^VITE_SUPABASE_URL=(.+)$/m.exec(readFileSync(".env.production", "utf8"))![1]!.trim();

describe("public/_headers", () => {
  it("全体に CSP・nosniff・Referrer-Policy・Permissions-Policy", () => {
    const all = rules.get("/*")!;
    expect(all.get("x-content-type-options")).toBe("nosniff");
    expect(all.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(all.get("permissions-policy")).toContain("camera=()");
    const csp = all.get("content-security-policy")!;
    expect(csp).toContain("frame-ancestors 'none'");
    // 自分と、Turnstile(タスク6-1)の Cloudflare だけ
    expect(csp).toContain("script-src 'self' https://challenges.cloudflare.com;");
    expect(csp).toContain("frame-src https://challenges.cloudflare.com;");
    expect(csp).not.toContain("unsafe-");
  });

  it("CSP の connect-src は、自分と .env.production の Supabase の URL だけ", () => {
    const csp = rules.get("/*")!.get("content-security-policy")!;
    const connect = /connect-src ([^;]+)/.exec(csp)![1]!.trim().split(/\s+/);
    expect(connect).toEqual(["'self'", envUrl]);
  });

  it("長いキャッシュはハッシュ付きの /assets/* だけ(ほかの規則に Cache-Control を書かない)", () => {
    expect(rules.get("/assets/*")!.get("cache-control")).toBe("public, max-age=31536000, immutable");
    for (const [path, headers] of rules)
      if (path !== "/assets/*") expect(headers.has("cache-control"), path).toBe(false);
  });

  it("規則は 100 個まで・1行 2,000 文字まで(Cloudflare の上限)", () => {
    const text = readFileSync("public/_headers", "utf8");
    expect(rules.size).toBeLessThanOrEqual(100);
    for (const line of text.split("\n")) expect(line.length).toBeLessThanOrEqual(2000);
  });
});

describe("404 ページ", () => {
  it("wrangler.jsonc が 404-page を使い、public/404.html がある", () => {
    expect(readFileSync("wrangler.jsonc", "utf8")).toMatch(/"not_found_handling":\s*"404-page"/);
    expect(existsSync("public/404.html")).toBe(true);
  });
});
