// 保存先(Supabase)を読む入口(SPEC.md 6章、docs/DESIGN.md 5章)。
// 公開用のキーだけを使う(読むだけ。書く権限はテーブルの側で外してある)。
// supabase-js は、最初の表示を遅らせないように、読むときに初めて読み込む。

import type { SupabaseClient } from "@supabase/supabase-js";
import { VISITOR_COLUMNS } from "./visitor";

export interface SupabaseConfig {
  url: string;
  key: string;
}

/** ビルドの環境変数(.env、Cloudflare のビルド設定)。どちらかが空なら保存先なしで動く */
export function supabaseConfig(env: Record<string, unknown> = import.meta.env): SupabaseConfig | null {
  const url =
    typeof env.VITE_SUPABASE_URL === "string" ? env.VITE_SUPABASE_URL.trim().replace(/\/rest\/v1\/?$/, "") : "";
  const key = typeof env.VITE_SUPABASE_PUBLISHABLE_KEY === "string" ? env.VITE_SUPABASE_PUBLISHABLE_KEY.trim() : "";
  if (!url || !key) return null;
  // 秘密のキーは、ブラウザに配ってはいけない(ビルド後の確認でも止める。scripts/check-dist.ts)
  // (地図は止めず、保存先なしで動かす)
  if (key.startsWith("sb_secret_")) {
    console.error("VITE_SUPABASE_PUBLISHABLE_KEY に秘密のキーが入っています。保存先を使いません");
    return null;
  }
  return { url, key };
}

/** 一定時間で読むのをあきらめる(止まっているプロジェクトで待ち続けない) */
export const READ_TIMEOUT_MS = 8000;

let client: Promise<SupabaseClient> | null = null;

function getClient(cfg: SupabaseConfig): Promise<SupabaseClient> {
  client ??= import("@supabase/supabase-js").then(({ createClient }) =>
    createClient(cfg.url, cfg.key, { auth: { persistSession: false, autoRefreshToken: false } }),
  );
  return client;
}

/** 訪問者の遺伝子(隠していない行。RLS で絞られる)を、追加の古い順に読む */
export async function fetchVisitorRows(cfg: SupabaseConfig): Promise<unknown[]> {
  const sb = await getClient(cfg);
  const { data, error } = await sb
    .from("visitor_genes")
    .select(VISITOR_COLUMNS)
    .order("created_at", { ascending: true })
    .abortSignal(AbortSignal.timeout(READ_TIMEOUT_MS));
  if (error) throw new Error(error.message);
  return data ?? [];
}

/** 全遺伝子の詳細の1遺伝子分(タスク5.5 の器。docs/DESIGN.md 5.2)。なければ空の配列 */
export async function fetchAnnotationRows(cfg: SupabaseConfig, strainId: string, locusTag: string): Promise<unknown[]> {
  const sb = await getClient(cfg);
  const { data, error } = await sb
    .from("gene_annotation_fields")
    .select("field,value,source_db,source_id,source_release,retrieved_at,method,derived_from,check")
    .eq("strain_id", strainId)
    .eq("locus_tag", locusTag)
    // 押してから待たせないように、届かなければすぐ「読めませんでした」にする(訪問者の一覧は裏で読むので、やり直す)
    .retry(false)
    .abortSignal(AbortSignal.timeout(READ_TIMEOUT_MS));
  if (error) throw new Error(error.message);
  return data ?? [];
}

/** 補足の宛先: 番号のある遺伝子か、訪問者の追加した遺伝子(Q-54) */
export type NoteTarget = { locusTag: string } | { visitorGeneId: string };

/** 訪問者の補足(タスク6-1。隠していない行。RLS で絞られる)を、1遺伝子分、古い順に読む */
export async function fetchVisitorNotes(cfg: SupabaseConfig, strainId: string, target: NoteTarget): Promise<unknown[]> {
  const sb = await getClient(cfg);
  const base = sb.from("visitor_notes").select("id,note,source_note,created_at").eq("strain_id", strainId);
  const { data, error } = await (
    "locusTag" in target ? base.eq("locus_tag", target.locusTag) : base.eq("visitor_gene_id", target.visitorGeneId)
  )
    .order("created_at", { ascending: true })
    .abortSignal(AbortSignal.timeout(READ_TIMEOUT_MS));
  if (error) throw new Error(error.message);
  return data ?? [];
}
