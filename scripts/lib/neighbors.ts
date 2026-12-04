// 周辺の遺伝子の軽いファイル(Q-13 で決定。DESIGN.md 7.5)。
// 全遺伝子のうち、b番号・名前・位置・鎖だけを配る。説明・タンパク質名・UniProt ID・照合のメモは入れない。
// 置き場所は public/neighbors/<accession>.json(ビルドでそのまま配信される)。

import type { GeneratedGene } from "./verify.js";

/** 1遺伝子の並び。この順で配列にする */
export const NEIGHBOR_FIELDS = ["locusTag", "symbol", "start", "end", "strand"] as const;

export type NeighborRow = [locusTag: string, symbol: string, start: number, end: number, strand: "+" | "-"];

export interface NeighborsMeta {
  accession: string;
  length: number;
  /** 出典(例 "NC_000913.3 / 2026-12-03") */
  source: string;
  fields: typeof NEIGHBOR_FIELDS;
  note: string;
}

export const NEIGHBORS_NOTE =
  "周辺の遺伝子(位置・向き・名前だけ)。取得スクリプトが NCBI の注釈から作る。手で直さない。説明などは入れない(DESIGN.md 7.5)";

/** 全遺伝子 → 軽いファイルの行(start の順。名前がなければ b番号を名前にする) */
export function toNeighborRows(genes: readonly GeneratedGene[]): NeighborRow[] {
  return [...genes]
    .sort((a, b) => a.start - b.start || (a.locusTag < b.locusTag ? -1 : a.locusTag > b.locusTag ? 1 : 0))
    .map((g) => [g.locusTag, g.symbol ?? g.locusTag, g.start, g.end, g.strand]);
}

/** ファイルの中身(1遺伝子1行。同じ入力からは同じ文字列) */
export function formatNeighbors(meta: Omit<NeighborsMeta, "fields" | "note">, genes: readonly GeneratedGene[]): string {
  const full: NeighborsMeta = { ...meta, fields: NEIGHBOR_FIELDS, note: NEIGHBORS_NOTE };
  const rows = toNeighborRows(genes).map((r) => "    " + JSON.stringify(r));
  return `{\n  "meta": ${JSON.stringify(full)},\n  "genes": [\n${rows.join(",\n")}\n  ]\n}\n`;
}

/** 配信してよい形か(漏洩ガード用)。問題があればその理由、なければ null */
export function neighborsProblem(content: string): string | null {
  let doc: unknown;
  try {
    doc = JSON.parse(content);
  } catch {
    return "JSON として読めない";
  }
  if (typeof doc !== "object" || doc === null) return "形が違う";
  const keys = Object.keys(doc).sort();
  if (keys.join(",") !== "genes,meta") return `許していない項目がある(${keys.join(",")})`;
  const { meta, genes } = doc as { meta: unknown; genes: unknown };
  if (typeof meta !== "object" || meta === null) return "meta がない";
  const metaKeys = Object.keys(meta).sort().join(",");
  if (metaKeys !== "accession,fields,length,note,source") return `meta に許していない項目がある(${metaKeys})`;
  if (JSON.stringify((meta as { fields: unknown }).fields) !== JSON.stringify(NEIGHBOR_FIELDS))
    return "fields が決まりと違う";
  if (!Array.isArray(genes)) return "genes が配列でない";
  for (const [i, r] of genes.entries()) {
    const ok =
      Array.isArray(r) &&
      r.length === NEIGHBOR_FIELDS.length &&
      typeof r[0] === "string" &&
      typeof r[1] === "string" &&
      Number.isInteger(r[2]) &&
      Number.isInteger(r[3]) &&
      (r[4] === "+" || r[4] === "-");
    if (!ok) return `genes[${i}] の形が違う(許した項目だけの並びでない)`;
  }
  return null;
}
