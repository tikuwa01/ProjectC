// 送り口の Worker(タスク6-1、docs/DESIGN.md 5.3)。Turnstile と Supabase は偽物にする。

import { readdirSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import worker, { type Env, INITIAL_FILES, ipHash } from "./index";

const ORIGIN = "https://projectc.tikuwaman-www.workers.dev";
const PREVIEW = "https://abc123-projectc.tikuwaman-www.workers.dev";

const env = (over: Partial<Env> = {}): Env => ({
  ASSETS: {
    fetch: async (req: Request) => {
      const name = new URL(req.url).pathname.replace(/^\//, "");
      try {
        return new Response(readFileSync(`public/${decodeURIComponent(name)}`, "utf8"));
      } catch {
        return new Response("", { status: 404 });
      }
    },
  },
  SUPABASE_URL: "https://db.example",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
  WRITE_HOST: "projectc.tikuwaman-www.workers.dev",
  TURNSTILE_SITE_KEY: "site-key",
  TURNSTILE_SECRET_KEY: "secret",
  SUBMIT_TOKEN: "t".repeat(64),
  ...over,
});

interface Call {
  url: string;
  body: unknown;
}

/** 外への通信の偽物。Turnstile は turnstileOk、Supabase の関数は rpc の答え */
function mockFetch(opts: {
  turnstileOk?: boolean;
  hostname?: string;
  rpc?: (fn: string, args: Record<string, unknown>) => unknown;
}) {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", async (input: string, init: RequestInit) => {
    if (input.startsWith("https://challenges.cloudflare.com/")) {
      calls.push({ url: input, body: null });
      return Response.json({
        success: opts.turnstileOk ?? true,
        hostname: opts.hostname ?? "projectc.tikuwaman-www.workers.dev",
      });
    }
    const fn = input.split("/rpc/")[1]!;
    const args = JSON.parse(String(init.body)) as Record<string, unknown>;
    calls.push({ url: input, body: args });
    const r = opts.rpc?.(fn, args);
    return r === undefined ? new Response("", { status: 404 }) : Response.json(r);
  });
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

const GENE = {
  strainId: "ecoli-k12-mg1655",
  repliconId: "ecoli-k12-mg1655:chr",
  symbol: "zzzNew1",
  proteinName: "",
  alias: "",
  roleTags: ["輸送"],
  description: "説明",
  uniprotId: "",
  start: 100,
  end: 400,
  strand: "+",
  sourceNote: "https://example.org/paper",
};

const post = (body: unknown, origin = ORIGIN, headers: Record<string, string> = {}) =>
  new Request(`${origin}/api/submit`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin, "CF-Connecting-IP": "203.0.113.5", ...headers },
    body: JSON.stringify(body),
  });

const call = async (req: Request, e = env()) => {
  const res = await worker.fetch(req, e);
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
};

describe("/api/submit", () => {
  it("新しい遺伝子: 確かめて関数を呼ぶ。IP は崩した値だけ渡す", async () => {
    const calls = mockFetch({ rpc: () => ({ ok: true, id: "11111111-1111-4111-8111-111111111111" }) });
    const r = await call(post({ kind: "gene", gene: GENE, turnstileToken: "tok" }));
    expect(r).toEqual({ status: 200, body: { ok: true, id: "11111111-1111-4111-8111-111111111111", dryRun: false } });
    const rpc = calls.find((c) => c.url.includes("/rpc/submit_visitor_gene"))!;
    const args = rpc.body as Record<string, unknown>;
    expect(args.p_token).toBe("t".repeat(64));
    expect(args.p_ip_hash).toBe(await ipHash("t".repeat(64), "203.0.113.5"));
    expect(JSON.stringify(args)).not.toContain("203.0.113.5");
    expect(args.p_gene).toMatchObject({ symbol: "zzzNew1", role_tags: ["輸送"], pos_start: 100, protein_name: null });
  });

  it("プレビューのホストでは書かない(試し送信)", async () => {
    const calls = mockFetch({ hostname: new URL(PREVIEW).hostname, rpc: () => ({ ok: true, id: "x" }) });
    const r = await call(post({ kind: "gene", gene: GENE, turnstileToken: "tok" }, PREVIEW));
    expect(r.body).toEqual({ ok: true, id: "dry-run", dryRun: true });
    expect(calls.some((c) => c.url.includes("/rpc/"))).toBe(false);
  });

  it("既にある遺伝子の名前・番号・別名と重なれば断る(大文字・小文字は区別しない)", async () => {
    mockFetch({ rpc: () => ({ ok: true, id: "x" }) });
    for (const [symbol, alias, want] of [
      ["LACZ", "", "lacZ"],
      ["zzz", "b0344", "lacZ"],
      ["thrL", "", "thrL"],
      ["zzz", "β-gal", "lacZ"],
    ] as const) {
      const r = await call(post({ kind: "gene", gene: { ...GENE, symbol, alias }, turnstileToken: "tok" }));
      expect(r.status).toBe(409);
      expect(r.body).toMatchObject({ ok: false, code: "duplicate", duplicate: { symbol: want } });
    }
  });

  it("中身の誤りは欄ごとに返す(関数は呼ばない)", async () => {
    const calls = mockFetch({});
    const r = await call(
      post({
        kind: "gene",
        gene: { ...GENE, roleTags: ["未分類"], start: 0, description: "see https://x" },
        turnstileToken: "tok",
      }),
    );
    expect(r.status).toBe(400);
    const fields = (r.body.errors as { field: string }[]).map((e) => e.field).sort();
    expect(fields).toEqual(["description", "roleTags", "start"]);
    expect(calls).toHaveLength(0);
  });

  it("Turnstile が別のホストの答えなら断る", async () => {
    mockFetch({ hostname: "evil.example", rpc: () => ({ ok: true, id: "x" }) });
    const r = await call(post({ kind: "gene", gene: GENE, turnstileToken: "tok" }));
    expect(r).toMatchObject({ status: 403, body: { code: "turnstile" } });
  });

  it("Turnstile が通らなければ断る", async () => {
    const calls = mockFetch({ turnstileOk: false, rpc: () => ({ ok: true, id: "x" }) });
    const r = await call(post({ kind: "gene", gene: GENE, turnstileToken: "tok" }));
    expect(r).toMatchObject({ status: 403, body: { code: "turnstile" } });
    expect(calls.some((c) => c.url.includes("/rpc/"))).toBe(false);
  });

  it("別のサイトからの送信・JSON でない送信・大きすぎる送信は断る", async () => {
    mockFetch({});
    const other = post({ kind: "gene", gene: GENE, turnstileToken: "tok" }, ORIGIN, { Origin: "https://evil.example" });
    expect((await call(other)).status).toBe(403);
    const form = new Request(`${ORIGIN}/api/submit`, {
      method: "POST",
      headers: { Origin: ORIGIN, "Content-Type": "text/plain" },
      body: "{}",
    });
    expect((await call(form)).status).toBe(415);
    const big = post({ kind: "gene", gene: { ...GENE, description: "あ".repeat(9000) }, turnstileToken: "tok" });
    expect((await call(big)).status).toBe(413);
  });

  it("補足: 宛先は株の番号のある遺伝子か、訪問者の遺伝子", async () => {
    const calls = mockFetch({ rpc: () => ({ ok: true, id: "22222222-2222-4222-8222-222222222222" }) });
    const note = { strainId: "ecoli-k12-mg1655", locusTag: "b0001", visitorGeneId: "", note: "メモ", sourceNote: "" };
    const ok = await call(post({ kind: "note", note, turnstileToken: "tok" }));
    expect(ok.body).toMatchObject({ ok: true, dryRun: false });
    expect(calls.find((c) => c.url.includes("/rpc/submit_visitor_note"))!.body).toMatchObject({
      p_note: { strain_id: "ecoli-k12-mg1655", locus_tag: "b0001", note: "メモ", source_note: null },
    });
    const bad = await call(post({ kind: "note", note: { ...note, locusTag: "b9999x" }, turnstileToken: "tok" }));
    expect(bad).toMatchObject({ status: 400, body: { code: "unknown_gene" } });
  });

  it("補足: 訪問者の遺伝子への補足は、番号の照合をせず関数に任せる(Q-54)", async () => {
    const vg = "1d871d9e-7c73-4fea-8b0b-841d0bf407c1";
    const note = { strainId: "ecoli-k12-mg1655", locusTag: "", visitorGeneId: vg, note: "メモ", sourceNote: "" };
    const calls = mockFetch({ rpc: () => ({ ok: true, id: "22222222-2222-4222-8222-222222222222" }) });
    const ok = await call(post({ kind: "note", note, turnstileToken: "tok" }));
    expect(ok.body).toMatchObject({ ok: true, dryRun: false });
    expect(calls.find((c) => c.url.includes("/rpc/submit_visitor_note"))!.body).toMatchObject({
      p_note: { locus_tag: null, visitor_gene_id: vg },
    });
    vi.unstubAllGlobals();
    mockFetch({ rpc: () => ({ ok: false, code: "unknown_gene" }) });
    const gone = await call(post({ kind: "note", note, turnstileToken: "tok" }));
    expect(gone).toMatchObject({ status: 400, body: { code: "unknown_gene" } });
  });

  it("関数の答え(上限・訪問者の遺伝子との重なり・合言葉の違い・関数がない)を伝える", async () => {
    const cases: [unknown, number, string][] = [
      [{ ok: false, code: "limit_ip" }, 429, "limit_ip"],
      [{ ok: false, code: "limit_site" }, 429, "limit_site"],
      [{ ok: false, code: "duplicate", id: "33333333-3333-4333-8333-333333333333" }, 409, "duplicate"],
      [{ ok: false, code: "token" }, 503, "not_ready"],
      [undefined, 502, "error"],
    ];
    for (const [answer, status, code] of cases) {
      mockFetch({ rpc: () => answer });
      const r = await call(post({ kind: "gene", gene: GENE, turnstileToken: "tok" }));
      expect(r).toMatchObject({ status, body: { code } });
      vi.unstubAllGlobals();
    }
  });

  it("秘密の値がなければ準備中", async () => {
    mockFetch({});
    const r = await call(post({ kind: "gene", gene: GENE, turnstileToken: "tok" }), env({ SUBMIT_TOKEN: "" }));
    expect(r).toMatchObject({ status: 503, body: { code: "not_ready" } });
  });
});

describe("/api/status", () => {
  const get = (origin = ORIGIN) => new Request(`${origin}/api/status`);

  it("合言葉が合えば受付中。サイトキーを渡す", async () => {
    mockFetch({ rpc: () => ({ token_ok: true, site_full: false }) });
    expect((await call(get())).body).toEqual({ ready: true, preview: false, siteFull: false, siteKey: "site-key" });
    mockFetch({ rpc: () => ({ token_ok: true, site_full: true }) });
    expect((await call(get(PREVIEW))).body).toEqual({
      ready: true,
      preview: true,
      siteFull: true,
      siteKey: "site-key",
    });
  });

  it("関数がない(SQL を流す前)・合言葉が違う・秘密の値がないときは準備中", async () => {
    mockFetch({});
    expect((await call(get())).body).toMatchObject({ ready: false, siteKey: null });
    mockFetch({ rpc: () => ({ token_ok: false }) });
    expect((await call(get())).body).toMatchObject({ ready: false });
    expect((await call(get(), env({ TURNSTILE_SECRET_KEY: "" }))).body).toMatchObject({ ready: false });
  });
});

describe("Worker の設定", () => {
  it("初期データのファイルはすべて Worker にも入っている(名前の重なりを確かめるため)", () => {
    const files = readdirSync("data").filter((f) => /^genes_initial.*\.json$/.test(f));
    expect(Object.keys(INITIAL_FILES)).toHaveLength(files.length);
  });

  it("wrangler.jsonc の Supabase の値は .env.production と同じで、秘密の値を書いていない", () => {
    const w = readFileSync("wrangler.jsonc", "utf8");
    const prod = readFileSync(".env.production", "utf8");
    const url = /^VITE_SUPABASE_URL=(.+)$/m
      .exec(prod)![1]!
      .trim()
      .replace(/\/rest\/v1\/?$/, "");
    const key = /^VITE_SUPABASE_PUBLISHABLE_KEY=(.+)$/m.exec(prod)![1]!.trim();
    expect(w).toContain(`"SUPABASE_URL": "${url}"`);
    expect(w).toContain(`"SUPABASE_PUBLISHABLE_KEY": "${key}"`);
    expect(w).not.toMatch(/sb_secret_|"TURNSTILE_SECRET_KEY"\s*:|"SUBMIT_TOKEN"\s*:/);
    expect(w).toContain('"run_worker_first": ["/api/*"]');
  });

  it("/api のほかは静的アセットに渡す", async () => {
    const res = await worker.fetch(new Request(`${ORIGIN}/robots.txt`), env());
    expect(res.status).toBe(200);
  });
});
