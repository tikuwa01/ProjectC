// 注目点(一覧 → 株 → 遺伝子)と URL のクエリ(SPEC.md 4章、Q-10。DESIGN.md 4.3)。画面を使わない純粋な関数。

import type { GeneStore } from "../model/geneStore";
import type { Gene, Strain } from "../model/types";

export type Focus =
  { kind: "list" } | { kind: "strain"; strainId: string } | { kind: "gene"; strainId: string; geneId: string };

export const LIST: Focus = { kind: "list" };

export const GENE_NOT_FOUND_MESSAGE = "この遺伝子は見つかりませんでした";

export interface FocusContext {
  strains: Strain[];
  genes: GeneStore;
}

/** 比べたり、テストの印にしたりするための文字列: list / strain:<id> / gene:<id> */
export function focusKey(f: Focus): string {
  if (f.kind === "list") return "list";
  if (f.kind === "strain") return `strain:${f.strainId}`;
  return `gene:${f.geneId}`;
}

export function sameFocus(a: Focus, b: Focus): boolean {
  return focusKey(a) === focusKey(b);
}

/** 「戻る」の行き先: 遺伝子 → 株 → 一覧 */
export function parentFocus(f: Focus): Focus {
  if (f.kind === "gene") return { kind: "strain", strainId: f.strainId };
  return LIST;
}

/** URL で遺伝子を指す値: 初期データはその株でよく使う番号(b番号、Kazusa の番号)、訪問者の追加分は id(SPEC.md 4章) */
export function geneUrlKey(g: Gene): string {
  return g.locusTag ?? g.id;
}

/** 遺伝子が属する株 */
export function strainOfGene(g: Gene, strains: Strain[]): Strain | undefined {
  return strains.find((s) => s.replicons.some((r) => r.id === g.repliconId));
}

/** 注目点 → URL のクエリ(先頭の ? を含む。一覧は空文字) */
export function focusToQuery(f: Focus, ctx: FocusContext): string {
  if (f.kind === "list") return "";
  const q = new URLSearchParams({ strain: f.strainId });
  if (f.kind === "gene") {
    const g = ctx.genes.findById(f.geneId);
    q.set("gene", g ? geneUrlKey(g) : f.geneId);
  }
  return `?${q.toString()}`;
}

export interface ResolvedQuery {
  focus: Focus;
  /** 指定された遺伝子が見つからなかった(株のレベルで知らせる) */
  geneNotFound: boolean;
}

/**
 * URL のクエリ → 注目点(SPEC.md 4章)。
 * - 遺伝子が見つからない(位置のない遺伝子、別の株の遺伝子を含む)→ 株のレベル + 知らせる
 * - 株が見つからない、準備中の株 → 一覧
 * - gene だけで strain がない → 遺伝子の DNA 分子から株を決める
 */
export function queryToFocus(search: string, ctx: FocusContext): ResolvedQuery {
  const q = new URLSearchParams(search);
  const strainParam = q.get("strain");
  const geneParam = q.get("gene");
  let strain = strainParam ? ctx.strains.find((s) => s.id === strainParam) : undefined;
  // 遺伝子は、株が指定されていればその株の中だけで探す(Q-18。株ごとに番号の付け方が違うため)
  const scope = strain ? new Set(strain.replicons.map((r) => r.id)) : undefined;
  const gene = geneParam
    ? (ctx.genes.findByLocusTag(geneParam, scope) ??
      [ctx.genes.findById(geneParam)].find((g) => g && (!scope || scope.has(g.repliconId))))
    : undefined;
  if (!strainParam && gene) strain = strainOfGene(gene, ctx.strains);
  if (!strain || !strain.available) return { focus: LIST, geneNotFound: false };

  const strainFocus: Focus = { kind: "strain", strainId: strain.id };
  if (!geneParam) return { focus: strainFocus, geneNotFound: false };
  // 位置のない遺伝子は地図に置けないので、見つからない扱いにする(位置不明の遺伝子は P3 の訪問者の追加で出てくる)
  if (!gene || gene.position === null || strainOfGene(gene, ctx.strains)?.id !== strain.id)
    return { focus: strainFocus, geneNotFound: true };
  return { focus: { kind: "gene", strainId: strain.id, geneId: gene.id }, geneNotFound: false };
}

/**
 * 隣の菌(Q-14。SPEC.md 4章): 一覧の並び(displayOrder)で、strainId の前(-1)・次(+1)にある、寄れる株。
 * 準備中の枠は飛ばす。端では null(一周しない)。
 */
export function adjacentStrain(strainId: string, strains: Strain[], dir: -1 | 1): Strain | null {
  const ordered = strains.filter((s) => s.available).sort((a, b) => a.displayOrder - b.displayOrder);
  const i = ordered.findIndex((s) => s.id === strainId);
  if (i < 0) return null;
  return ordered[i + dir] ?? null;
}
