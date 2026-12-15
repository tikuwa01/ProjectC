// 訪問者の送り口(タスク6-1。docs/DESIGN.md 5.3、SPEC.md 6章)。
// wrangler.jsonc の run_worker_first で /api/* だけがここを通る。ほかは静的アセット(dist/)のまま。
// Supabase の秘密のキーは持たない。公開用のキーで書く関数を呼び、関数が合言葉(SUBMIT_TOKEN)を確かめる(Q-53)。
// 本番のホスト(WRITE_HOST)以外(ブランチのプレビュー)では、確かめるだけで書かない(試し送信)。

import roleTagMap from "../data/role-tag-map.json";
import strainsJson from "../data/strains.json";
import initialMg1655 from "../data/genes_initial.json";
import initialPcc6803 from "../data/genes_initial.synechocystis-pcc6803.json";
import {
  duplicateOf,
  type FieldError,
  geneRow,
  nameKey,
  noteRow,
  parseSubmission,
  type SubmissionContext,
  type SubmitResult,
  type SubmitStatus,
  UNCLASSIFIED_TAG,
  validateGene,
  validateNote,
} from "../src/model/submission";

export interface Env {
  ASSETS: { fetch: (req: Request) => Promise<Response> };
  SUPABASE_URL?: string;
  SUPABASE_PUBLISHABLE_KEY?: string;
  /** 書いてよいホスト(本番)。ほかのホストは試し送信 */
  WRITE_HOST?: string;
  /** Turnstile のサイトキー(公開してよい) */
  TURNSTILE_SITE_KEY?: string;
  /** 秘密(ユーザーが Cloudflare の画面で入れる) */
  TURNSTILE_SECRET_KEY?: string;
  SUBMIT_TOKEN?: string;
}

/** 初期データのファイル(株の id → 中身)。data/genes_initial*.json を足したらここにも足す(worker/index.test.ts で確かめる) */
export const INITIAL_FILES: Record<string, unknown> = {
  "ecoli-k12-mg1655": initialMg1655,
  "synechocystis-pcc6803": initialPcc6803,
};

interface StrainInfo {
  id: string;
  replicons: { id: string; length: number; accession: string | null }[];
}

const STRAINS: StrainInfo[] = (
  strainsJson as {
    strains: {
      id: string;
      available: boolean;
      replicons: { id: string; length: number | null; present: boolean; refSeqAccession: string | null }[];
    }[];
  }
).strains
  .filter((s) => s.available)
  .map((s) => ({
    id: s.id,
    replicons: s.replicons
      .filter((r) => r.present && typeof r.length === "number")
      .map((r) => ({ id: r.id, length: r.length as number, accession: r.refSeqAccession })),
  }));

export const CONTEXT: SubmissionContext = {
  replicons: (strainId) => STRAINS.find((s) => s.id === strainId)?.replicons ?? [],
  tagNames: new Set(
    (roleTagMap as { tags: { tag: string }[] }).tags.map((t) => t.tag).filter((t) => t !== UNCLASSIFIED_TAG),
  ),
};

/** 送信の大きさの上限(バイト) */
const MAX_BODY = 16 * 1024;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });

const fail = (code: Extract<SubmitResult, { ok: false }>["code"], status: number, extra: object = {}) =>
  json({ ok: false, code, ...extra } satisfies SubmitResult, status);

const configured = (env: Env) =>
  !!(
    env.SUPABASE_URL &&
    env.SUPABASE_PUBLISHABLE_KEY &&
    env.TURNSTILE_SITE_KEY &&
    env.TURNSTILE_SECRET_KEY &&
    env.SUBMIT_TOKEN
  );

const isPreview = (env: Env, url: URL) => url.hostname !== env.WRITE_HOST;

/** Supabase の関数を公開用のキーで呼ぶ。関数がない(SQL を流す前)・届かないときは null */
async function rpc(env: Env, fn: string, args: Record<string, unknown>): Promise<Record<string, unknown> | null> {
  try {
    const res = await fetch(`${env.SUPABASE_URL!.replace(/\/+$/, "")}/rest/v1/rpc/${fn}`, {
      method: "POST",
      headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY!, "Content-Type": "application/json" },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as unknown;
    return typeof body === "object" && body !== null ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** 接続元を崩した値(IP そのものは送らない)。HMAC-SHA256(合言葉, IP) の16進 */
export async function ipHash(token: string, ip: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(token),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(ip));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function verifyTurnstile(env: Env, token: string, ip: string, host: string): Promise<boolean> {
  if (!token || token.length > 2048) return false;
  try {
    const form = new FormData();
    form.append("secret", env.TURNSTILE_SECRET_KEY!);
    form.append("response", token);
    if (ip) form.append("remoteip", ip);
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(8000),
    });
    const r = (await res.json()) as { success?: boolean; hostname?: string };
    // テスト用のキーは hostname に "example.com" を返す。本物のキーは送ったページのホスト
    return r.success === true && (r.hostname === host || r.hostname === "example.com");
  } catch {
    return false;
  }
}

/** 株の既にある遺伝子の名前と番号(初期データ + 周辺の遺伝子のファイル)。番号の一覧も返す */
export async function knownGenes(
  env: Env,
  origin: string,
  strainId: string,
): Promise<{ names: Map<string, string>; loci: Set<string> } | null> {
  const strain = STRAINS.find((s) => s.id === strainId);
  if (!strain) return null;
  const names = new Map<string, string>();
  const loci = new Set<string>();
  const add = (name: unknown, symbol: string) => {
    if (typeof name === "string" && nameKey(name) !== "" && !names.has(nameKey(name))) names.set(nameKey(name), symbol);
  };
  const initial = INITIAL_FILES[strainId] as
    { genes?: { symbol: string; alias?: string | null; locusTag?: string | null; synonyms?: string[] }[] } | undefined;
  for (const g of initial?.genes ?? []) {
    add(g.symbol, g.symbol);
    add(g.alias, g.symbol);
    add(g.locusTag, g.symbol);
    for (const s of g.synonyms ?? []) add(s, g.symbol);
    if (g.locusTag) loci.add(g.locusTag);
  }
  for (const r of strain.replicons) {
    if (!r.accession) continue;
    const res = await env.ASSETS.fetch(new Request(`${origin}/neighbors/${encodeURIComponent(r.accession)}.json`));
    if (!res.ok) return null;
    const doc = (await res.json()) as { genes?: unknown[] };
    for (const row of doc.genes ?? []) {
      if (!Array.isArray(row) || typeof row[0] !== "string" || typeof row[1] !== "string") continue;
      add(row[1], row[1]);
      add(row[0], row[1]);
      loci.add(row[0]);
    }
  }
  return { names, loci };
}

async function status(env: Env, url: URL): Promise<Response> {
  const preview = isPreview(env, url);
  let ready = false;
  let siteFull = false;
  if (configured(env)) {
    const r = await rpc(env, "submit_status", { p_token: env.SUBMIT_TOKEN });
    ready = r?.token_ok === true;
    siteFull = r?.site_full === true;
  }
  return json({
    ready,
    preview,
    siteFull,
    siteKey: ready ? env.TURNSTILE_SITE_KEY! : null,
  } satisfies SubmitStatus);
}

async function submit(request: Request, env: Env, url: URL): Promise<Response> {
  if (!configured(env)) return fail("not_ready", 503);
  // 別のサイトのページからは受けない
  if (request.headers.get("Origin") !== url.origin) return fail("invalid", 403);
  if (!(request.headers.get("Content-Type") ?? "").startsWith("application/json")) return fail("invalid", 415);
  const raw = await request.text();
  if (new TextEncoder().encode(raw).length > MAX_BODY) return fail("invalid", 413);
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return fail("invalid", 400);
  }
  const sub = parseSubmission(body);
  if (!sub) return fail("invalid", 400);
  const errors: FieldError[] = sub.kind === "gene" ? validateGene(sub.gene, CONTEXT) : validateNote(sub.note, CONTEXT);
  if (errors.length > 0) return fail("invalid", 400, { errors });

  const ip = request.headers.get("CF-Connecting-IP") ?? "";
  if (!(await verifyTurnstile(env, sub.turnstileToken, ip, url.hostname))) return fail("turnstile", 403);

  const strainId = sub.kind === "gene" ? sub.gene.strainId : sub.note.strainId;
  const known = await knownGenes(env, url.origin, strainId);
  if (!known) return fail("error", 500);
  if (sub.kind === "gene") {
    const dup = duplicateOf(sub.gene, known.names);
    if (dup) return fail("duplicate", 409, { duplicate: { symbol: dup } });
  } else if (sub.note.visitorGeneId === "" && !known.loci.has(sub.note.locusTag)) {
    // 訪問者の遺伝子が宛先のときは、データベースの関数が確かめる(Q-54)
    return fail("unknown_gene", 400);
  }

  if (isPreview(env, url)) return json({ ok: true, id: "dry-run", dryRun: true } satisfies SubmitResult);

  const hash = await ipHash(env.SUBMIT_TOKEN!, ip || "unknown");
  const r =
    sub.kind === "gene"
      ? await rpc(env, "submit_visitor_gene", { p_token: env.SUBMIT_TOKEN, p_ip_hash: hash, p_gene: geneRow(sub.gene) })
      : await rpc(env, "submit_visitor_note", {
          p_token: env.SUBMIT_TOKEN,
          p_ip_hash: hash,
          p_note: noteRow(sub.note),
        });
  if (!r) return fail("error", 502);
  if (r.ok === true && typeof r.id === "string")
    return json({ ok: true, id: r.id, dryRun: false } satisfies SubmitResult);
  switch (r.code) {
    case "limit_ip":
      return fail("limit_ip", 429);
    case "limit_site":
      return fail("limit_site", 429);
    case "duplicate":
      return fail("duplicate", 409, { duplicate: { id: typeof r.id === "string" ? r.id : undefined } });
    case "invalid":
      return fail("invalid", 400);
    case "unknown_gene":
      return fail("unknown_gene", 400);
    case "token":
      return fail("not_ready", 503);
    default:
      return fail("error", 502);
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/api/status" && request.method === "GET") return status(env, url);
    if (url.pathname === "/api/submit") {
      if (request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
      return submit(request, env, url);
    }
    if (url.pathname.startsWith("/api/")) return json({ ok: false, code: "not_found" }, 404);
    return env.ASSETS.fetch(request);
  },
};
