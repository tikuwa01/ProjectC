// 役割タグの絞り込み(F-05。SPEC.md 4章、docs/DESIGN.md 4.6.3・4.6.4)。画面を使わない純粋な関数。
// タグの一覧と件数、ヒット、DNA 分子ごとの並び・通し番号・

import type { DetailedGene, Gene, PlacedGene } from "../model/types";
import { isPlaced } from "../model/types";

export interface TagCount {
  tag: string;
  count: number;
}

/** 詳細のある遺伝子(初期データ・訪問者の追加)か。周辺の遺伝子はタグを持たない */
export function isDetailed(g: Gene): g is DetailedGene {
  return g.origin !== "neighbor";
}

/** 遺伝子たちのタグと件数。件数の多い順、同じ件数は名前順 */
export function tagCounts(genes: readonly Gene[]): TagCount[] {
  const counts = new Map<string, number>();
  for (const g of genes) {
    if (!isDetailed(g)) continue;
    for (const t of new Set(g.roleTags)) counts.set(t, (counts.get(t) ?? 0) + 1);
  }
  return [...counts]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, "ja"));
}

/**
 * ヒットか。タグは「選んだタグのどれかを持つ」(または)、探す文字(F-08)は「当てはまる遺伝子の id に入っている」。
 * 両方あれば両方に当てはまるもの(かつ)。どちらもなければ絞り込みなし = すべて true。
 * 探す文字だけのときは、周辺の遺伝子もヒットになれる(タグは詳細のある遺伝子だけが持つ)
 */
export function isHit(g: Gene, selected: ReadonlySet<string>, search: ReadonlySet<string> | null = null): boolean {
  if (search && !search.has(g.id)) return false;
  if (selected.size === 0) return true;
  return isDetailed(g) && g.roleTags.some((t) => selected.has(t));
}

/** ヒットに数えるか(番号・件数)。絞り込みがなければ詳細のある遺伝子だけ、探す文字があれば周辺の遺伝子も */
function counts(g: Gene, selected: ReadonlySet<string>, search: ReadonlySet<string> | null): boolean {
  return isHit(g, selected, search) && (search !== null || isDetailed(g));
}

export interface RingHits {
  repliconId: string;
  length: number;
  /** ヒット(並び順 = start の順。原点から時計回り) */
  hits: PlacedGene[];
}

/** 1本の環のヒットの並び。genes はその環の位置のある遺伝子(start の順) */
export function ringHits(
  repliconId: string,
  length: number,
  genes: readonly PlacedGene[],
  selected: ReadonlySet<string>,
  search: ReadonlySet<string> | null = null,
): RingHits {
  const hits = genes.filter((g) => counts(g, selected, search));
  return { repliconId, length, hits };
}

/** ヒットの通し番号の文字: ①〜⑳、㉑〜㊿、それより後は (51) */
export function hitNumber(n: number): string {
  if (n >= 1 && n <= 20) return String.fromCodePoint(0x2460 + n - 1);
  if (n >= 21 && n <= 35) return String.fromCodePoint(0x3251 + n - 21);
  if (n >= 36 && n <= 50) return String.fromCodePoint(0x32b1 + n - 36);
  return `(${n})`;
}

/** ヒットの位置のある遺伝子(絞り込み中のヒットの数を数えるため) */
export function placedHits(
  genes: readonly Gene[],
  selected: ReadonlySet<string>,
  search: ReadonlySet<string> | null = null,
): PlacedGene[] {
  return genes.filter((g): g is PlacedGene => isPlaced(g) && counts(g, selected, search));
}
