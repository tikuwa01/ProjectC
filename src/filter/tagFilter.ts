// 役割タグの絞り込み(F-05。SPEC.md 4章、docs/DESIGN.md 4.6.3・4.6.4・7.11)。画面を使わない純粋な関数。
// 絞り込みは「当てはまる遺伝子の id の集合」で表す(タグも探す文字(F-08)も同じ形。null は絞り込みなし)。

import type { Gene, PlacedGene } from "../model/types";
import { isPlaced } from "../model/types";

/** 番号を付けるのは、今見ている株のヒットがこの数以下のときだけ(P5-1b。㊿まで) */
export const HIT_NUMBER_LIMIT = 50;

/**
 * ヒットの名前を重ねて出す上限(SPEC.md 4章「地図の上のラベル」): 画面の短い辺 ÷ 18 を四捨五入し、10〜50 に収める。
 * 小さい画面では名前が端で切れたり注記にかかったりするため(P5-1b の確認でユーザーが依頼)
 */
export function hitMustLimit(viewport: { width: number; height: number }): number {
  return Math.min(HIT_NUMBER_LIMIT, Math.max(10, Math.round(Math.min(viewport.width, viewport.height) / 18)));
}

/** 複数のタグの組み合わせ(SPEC.md 4章 F-05): or = どれかを持つ(既定)、and = 全部を持つ */
export type TagMode = "or" | "and";

/**
 * 選んだタグ(ID)に当てはまる遺伝子の id。or はどれかを持つ、and は全部を持つ(タグが1つならどちらも同じ)。
 * tagsOf は遺伝子のタグの ID
 */
export function tagHitIds(
  genes: Iterable<Gene>,
  selected: ReadonlySet<string>,
  tagsOf: (g: Gene) => readonly string[],
  mode: TagMode = "or",
): Set<string> {
  const out = new Set<string>();
  if (selected.size === 0) return out;
  if (mode === "and" && selected.size > 1) {
    for (const g of genes) {
      const tags = tagsOf(g);
      if (tags.length < selected.size) continue;
      let n = 0;
      for (const t of tags) if (selected.has(t)) n++;
      if (n === selected.size) out.add(g.id);
    }
    return out;
  }
  for (const g of genes) if (tagsOf(g).some((t) => selected.has(t))) out.add(g.id);
  return out;
}

/**
 * ヒットか。タグも探す文字も「当てはまる id に入っている」。両方あれば両方に当てはまるもの(かつ)。
 * どちらもなければ絞り込みなし = すべて true
 */
export function isHit(g: Gene, tags: ReadonlySet<string> | null, search: ReadonlySet<string> | null = null): boolean {
  return (!tags || tags.has(g.id)) && (!search || search.has(g.id));
}

/** 絞り込み中か */
export const filtering = (tags: ReadonlySet<string> | null, search: ReadonlySet<string> | null) =>
  tags !== null || search !== null;

export interface RingHits {
  repliconId: string;
  length: number;
  /** ヒット(並び順 = start の順。原点から時計回り) */
  hits: PlacedGene[];
}

/** 1本の環のヒットの並び。genes はその環の位置のある遺伝子(start の順)。絞り込みがなければ空 */
export function ringHits(
  repliconId: string,
  length: number,
  genes: readonly PlacedGene[],
  tags: ReadonlySet<string> | null,
  search: ReadonlySet<string> | null = null,
): RingHits {
  return { repliconId, length, hits: placedHits(genes, tags, search) };
}

/** ヒットの通し番号の文字: ①〜⑳、㉑〜㊿、それより後は (51) */
export function hitNumber(n: number): string {
  if (n >= 1 && n <= 20) return String.fromCodePoint(0x2460 + n - 1);
  if (n >= 21 && n <= 35) return String.fromCodePoint(0x3251 + n - 21);
  if (n >= 36 && n <= 50) return String.fromCodePoint(0x32b1 + n - 36);
  return `(${n})`;
}

/** ヒットの位置のある遺伝子。絞り込みがなければ空 */
export function placedHits(
  genes: readonly Gene[],
  tags: ReadonlySet<string> | null,
  search: ReadonlySet<string> | null = null,
): PlacedGene[] {
  if (!filtering(tags, search)) return [];
  return genes.filter((g): g is PlacedGene => isPlaced(g) && isHit(g, tags, search));
}
