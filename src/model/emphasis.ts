// 遺伝子強調モード(F-10、SPEC.md 4章)で大きく見せる遺伝子(対象)と、環ごとの変換の表を作る。
// 対象は上から順に決まる:
//   1. タグか探す文字で絞り込み中なら、そのヒット(探す文字が多すぎて地図に出していないときは、絞り込みなしとして扱う)
//   2. 絞り込みがなければ、詳細のある遺伝子(初期データ・訪問者の追加)。周辺の遺伝子は入れない
//   3. それに加えて、注目している遺伝子(周辺の遺伝子でも入る。下見では変えない)

import { placedHits } from "../filter/tagFilter";
import type { GeneStore } from "./geneStore";
import { emphasizedProjection, type Projection } from "./projection";
import { type Gene, isPlaced, type PlacedGene } from "./types";

export interface EmphasisInput {
  /** 選んだタグ(空なら絞り込みなし) */
  filter: ReadonlySet<string>;
  /** 探す文字に当てはまる id。null なら絞り込みなし */
  search: ReadonlySet<string> | null;
  /** 探す文字のヒットが多すぎて、地図に出していないか */
  tooMany: boolean;
  /** 注目している遺伝子(遺伝子の視点) */
  focusGeneId: string | null;
}

/** その環の対象の遺伝子(位置のあるものだけ) */
export function emphasisTargets(ringGenes: readonly Gene[], o: EmphasisInput): { start: number; end: number }[] {
  const search = o.tooMany ? null : o.search;
  const filtering = o.filter.size > 0 || search !== null;
  const base: PlacedGene[] = filtering
    ? placedHits(ringGenes, o.filter, search)
    : ringGenes.filter((g): g is PlacedGene => g.origin !== "neighbor" && isPlaced(g));
  const out = base.map((g) => g.position);
  if (o.focusGeneId && !base.some((g) => g.id === o.focusGeneId)) {
    const f = ringGenes.find((g) => g.id === o.focusGeneId);
    if (f && isPlaced(f)) out.push(f.position);
  }
  return out;
}

/** 環ごとの変換の表(環の id → 変換)。長さの分からない・ない環は入れない(等速) */
export function emphasisProjections(
  rings: readonly { repliconId: string; length: number | null; present: boolean }[],
  genes: GeneStore,
  o: EmphasisInput,
): Map<string, Projection> {
  const table = new Map<string, Projection>();
  for (const r of rings) {
    if (!r.present || r.length === null) continue;
    table.set(r.repliconId, emphasizedProjection(r.length, emphasisTargets(genes.all(r.repliconId), o)));
  }
  return table;
}

/** 2つの入力で対象が同じか(同じなら変換を作り直さない) */
export function sameEmphasis(a: EmphasisInput, b: EmphasisInput): boolean {
  const setEq = (x: ReadonlySet<string> | null, y: ReadonlySet<string> | null) =>
    x === y || (!!x && !!y && x.size === y.size && [...x].every((v) => y.has(v)));
  return (
    a.tooMany === b.tooMany && a.focusGeneId === b.focusGeneId && setEq(a.filter, b.filter) && setEq(a.search, b.search)
  );
}
