// 訪問者の遺伝子(F-09 前半。SPEC.md 6章、docs/DESIGN.md 5.1)。
// Supabase の visitor_genes の行を、アプリの遺伝子の型に変える。形の合わない行は捨てる(地図を止めない)。
// 照合の状態は、訪問者の自己申告なのでいつも unchecked(DESIGN.md 2.5)。

import type { DetailedGene, Position, Replicon } from "./types";
import { isPresent } from "./types";

/** 読む列(テーブルの列と同じ名前。supabase/migrations/) */
export const VISITOR_COLUMNS =
  "id,strain_id,replicon_id,symbol,protein_name,alias,role_tags,description,uniprot_id,pos_start,pos_end,strand,source_note,created_at";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const text = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);

function position(o: Record<string, unknown>, length: number): Position | null | undefined {
  const { pos_start: s, pos_end: e, strand } = o;
  if (s === null && e === null && strand === null) return null;
  if (!Number.isInteger(s) || !Number.isInteger(e) || (strand !== "+" && strand !== "-")) return undefined;
  const start = s as number;
  const end = e as number;
  if (start < 1 || end < 1 || start > length || end > length) return undefined;
  return { start, end, strand };
}

/**
 * 行 → 訪問者の遺伝子。repliconId は株の id と組みで確かめる(別の株の DNA 分子を名乗る行は捨てる)。
 * 捨てた行の数も返す(報告用)。
 */
export function parseVisitorRows(rows: unknown, replicons: Replicon[]): { genes: DetailedGene[]; skipped: number } {
  const byId = new Map(replicons.filter(isPresent).map((r) => [r.id, r]));
  const genes: DetailedGene[] = [];
  let skipped = 0;
  for (const v of Array.isArray(rows) ? (rows as unknown[]) : []) {
    const o = typeof v === "object" && v !== null ? (v as Record<string, unknown>) : null;
    const id = o && typeof o.id === "string" && UUID.test(o.id) ? o.id : null;
    const rep = o && typeof o.replicon_id === "string" ? byId.get(o.replicon_id) : undefined;
    const symbol = o ? text(o.symbol) : null;
    const tags = o && Array.isArray(o.role_tags) ? o.role_tags.filter((t): t is string => text(t) !== null) : [];
    const pos = o && rep ? position(o, rep.length) : undefined;
    if (!o || !id || !rep || !symbol || pos === undefined || !rep.id.startsWith(`${String(o.strain_id)}:`)) {
      skipped++;
      continue;
    }
    genes.push({
      id,
      repliconId: rep.id,
      symbol,
      locusTag: null,
      synonyms: [],
      position: pos,
      origin: "visitor",
      proteinName: text(o.protein_name),
      alias: text(o.alias),
      roleTags: tags,
      description: text(o.description),
      uniprotId: text(o.uniprot_id),
      uniprotCheck: "unchecked",
      positionCheck: pos ? "unchecked" : null,
      createdAt: text(o.created_at),
      sourceNote: text(o.source_note),
    });
  }
  return { genes, skipped };
}

/** 訪問者の補足(タスク6-1。SPEC.md 6章 Q-07)。照合していないので、いつも「未確認」 */
export interface VisitorNote {
  id: string;
  note: string;
  sourceNote: string | null;
  createdAt: string | null;
}

/** 行 → 補足。形の合わない行は捨てる */
export function parseVisitorNotes(rows: unknown): VisitorNote[] {
  const out: VisitorNote[] = [];
  for (const v of Array.isArray(rows) ? (rows as unknown[]) : []) {
    const o = typeof v === "object" && v !== null ? (v as Record<string, unknown>) : null;
    const id = o && typeof o.id === "string" && UUID.test(o.id) ? o.id : null;
    const note = o ? text(o.note) : null;
    if (!o || !id || !note) continue;
    out.push({ id, note, sourceNote: text(o.source_note), createdAt: text(o.created_at) });
  }
  return out;
}
