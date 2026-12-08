// 株のデータ(data/strains.json)と、株ごとのファイルの名前の決まり(DESIGN.md 7.12)。
// 株を足すたびに直す直書きをなくすため、スクリプトはここから株を引く。

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { LocusTagSource } from "./genbank.js";

export interface StrainReplicon {
  id: string;
  kind: string;
  present: boolean;
  refSeqAccession: string | null;
}

export interface StrainEntry {
  id: string;
  available: boolean;
  locusTagSource?: LocusTagSource | null;
  /** old_locus_tag のうち主な番号にするものの形(正規表現の文字列) */
  locusTagPattern?: string | null;
  uniprotOrganismId?: number | null;
  /** NCBI に遺伝子名がないとき、照合済みの UniProt の名前を使う(SPEC.md Q-30) */
  uniprotSymbolFallback?: boolean;
  replicons: StrainReplicon[];
}

/** 名前に株の id がない、最初からある初期データのファイル(src/model/data.ts と同じ例外) */
export const LEGACY_INITIAL_FILE = "genes_initial.json";
export const LEGACY_INITIAL_STRAIN = "ecoli-k12-mg1655";

/** 初期データのファイル名 → 株の id(`genes_initial.<株の id>.json`。初期データのファイルでなければ null) */
export function initialFileStrainId(name: string): string | null {
  const m = /^genes_initial(?:\.(.+))?\.json$/.exec(name);
  if (!m) return null;
  return m[1] ?? LEGACY_INITIAL_STRAIN;
}

/** 株の id → 初期データのファイル名 */
export function initialFileName(strainId: string): string {
  return strainId === LEGACY_INITIAL_STRAIN ? LEGACY_INITIAL_FILE : `genes_initial.${strainId}.json`;
}

/**
 * fetch-genes が UniProt の照合に使ったキャッシュの名前(.cache/uniprot/<名前>.json)。
 * 生物で引く株(uniprotOrganismId)は `organism-<番号>`、ほかは DNA 分子の番号ごと
 */
export function uniprotCacheKeys(strain: StrainEntry): string[] {
  if (strain.uniprotOrganismId) return [`organism-${strain.uniprotOrganismId}`];
  return strain.replicons.flatMap((r) => (r.present && r.refSeqAccession ? [r.refSeqAccession] : []));
}

/** old_locus_tag を主な番号にする株の、番号の形 */
export function locusTagRegExp(strain: Pick<StrainEntry, "id" | "locusTagSource" | "locusTagPattern">): RegExp | null {
  if (strain.locusTagSource !== "old_locus_tag") return null;
  if (!strain.locusTagPattern) throw new Error(`${strain.id}: old_locus_tag の株には locusTagPattern が必要です`);
  return new RegExp(strain.locusTagPattern);
}

export async function readStrains(root = "."): Promise<StrainEntry[]> {
  const doc = JSON.parse(await readFile(join(root, "data", "strains.json"), "utf8")) as { strains: StrainEntry[] };
  return doc.strains;
}
