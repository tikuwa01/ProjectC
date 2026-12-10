// 名前で探す(F-08。SPEC.md 4章)。画面を使わない純粋な関数。
// 探す元は、株の一覧の順・DNA 分子の順・ゲノム上の順に並べた遺伝子(初期データと周辺の遺伝子。のちに訪問者の追加)。

import type { Gene } from "../model/types";

/** 一度に出す候補の数 */
export const SEARCH_LIMIT = 20;

/** 比べるための形: 全角・半角をそろえ(NFKC)、小文字にし、前後の空白を除く */
export function normalize(text: string): string {
  return text.normalize("NFKC").toLowerCase().trim();
}

/** 並びの順位(小さいほど上) */
export const RANK = { exact: 0, symbolPrefix: 1, otherPrefix: 2, contains: 3, memo: 4 } as const;

export interface SearchHit {
  gene: Gene;
  rank: number;
  /** 合った項目の文字(候補の行で強調する。正規化する前の文字)。メモに合ったときは空(本文は出さない) */
  matched: string;
  /** 自分のメモ(F-12)に合った(名前などには合わない)。候補に「メモに一致」とだけ出す(Q-39) */
  memo?: true;
}

/** 遺伝子の id → 正規化したメモ(F-12。お気に入りのメモだけ。normalizeMemos で作る) */
export type MemoIndex = ReadonlyMap<string, string>;

export function normalizeMemos(memos: Iterable<readonly [string, string]>): MemoIndex {
  const out = new Map<string, string>();
  for (const [id, text] of memos) if (text.trim() !== "") out.set(id, normalize(text));
  return out;
}

export interface SearchResult {
  hits: SearchHit[];
  /** 合った件数の合計(SEARCH_LIMIT を超えた分も数える) */
  total: number;
}

/** その遺伝子で探す項目。初期データ・訪問者の追加はすべて、周辺の遺伝子は名前と番号だけ */
export function searchFields(g: Gene): string[] {
  const base = [g.symbol, ...g.synonyms, g.locusTag, g.refSeqLocusTag ?? null];
  const more = g.origin === "neighbor" ? [] : [g.alias, g.proteinName, g.uniprotId];
  return [...base, ...more].filter((x): x is string => !!x);
}

/** 正規化した項目を、遺伝子ごとに覚えておく(打つたびに 8,000件余りを正規化し直さない) */
const cache = new WeakMap<Gene, { symbol: string; fields: { raw: string; norm: string }[] }>();
function keysOf(g: Gene) {
  let k = cache.get(g);
  if (!k) {
    k = { symbol: normalize(g.symbol), fields: searchFields(g).map((raw) => ({ raw, norm: normalize(raw) })) };
    cache.set(g, k);
  }
  return k;
}

/** 1つの遺伝子の順位(合わなければ null)。名前などに合わず、メモに合えば順位 memo */
export function rankGene(g: Gene, q: string, memos?: MemoIndex): SearchHit | null {
  const hit = rankFields(g, q);
  if (hit || !memos) return hit;
  const m = memos.get(g.id);
  return m !== undefined && m.includes(q) ? { gene: g, rank: RANK.memo, matched: "", memo: true } : null;
}

function rankFields(g: Gene, q: string): SearchHit | null {
  const k = keysOf(g);
  if (k.symbol === q) return { gene: g, rank: RANK.exact, matched: g.symbol };
  if (k.symbol.startsWith(q)) return { gene: g, rank: RANK.symbolPrefix, matched: g.symbol };
  const prefix = k.fields.find((f) => f.norm.startsWith(q));
  if (prefix) return { gene: g, rank: RANK.otherPrefix, matched: prefix.raw };
  const inside = k.fields.find((f) => f.norm.includes(q));
  if (inside) return { gene: g, rank: RANK.contains, matched: inside.raw };
  return null;
}

/**
 * 探す。genes は並べたい順(株の一覧の順・DNA 分子の順・ゲノム上の順)で渡す。
 * 並びは、順位 → 渡した順(遺伝子の種類では分けない。P5-1b)。同じ遺伝子は1回だけ
 */
export function searchGenes(
  genes: Iterable<Gene>,
  query: string,
  limit = SEARCH_LIMIT,
  memos?: MemoIndex,
): SearchResult {
  const q = normalize(query);
  if (q === "") return { hits: [], total: 0 };
  const found: { hit: SearchHit; order: number }[] = [];
  const seen = new Set<string>();
  let order = 0;
  for (const g of genes) {
    order++;
    if (seen.has(g.id)) continue;
    seen.add(g.id);
    const hit = rankGene(g, q, memos);
    if (hit) found.push({ hit, order });
  }
  found.sort((a, b) => a.hit.rank - b.hit.rank || a.order - b.order);
  return { hits: found.slice(0, limit).map((f) => f.hit), total: found.length };
}

/** 探す文字に当てはまる遺伝子の id を全部(F-08 の絞り込み。比べ方は searchGenes と同じ)。空の入力は null */
export function matchIds(genes: Iterable<Gene>, query: string, memos?: MemoIndex): Set<string> | null {
  const q = normalize(query);
  if (q === "") return null;
  const ids = new Set<string>();
  for (const g of genes) if (!ids.has(g.id) && rankGene(g, q, memos)) ids.add(g.id);
  return ids;
}

/** 候補の行の文字を、合った所とそれ以外に分ける(強調用)。大文字・小文字は区別しない */
export function splitMatch(text: string, query: string): { text: string; match: boolean }[] {
  const q = normalize(query);
  const n = normalize(text);
  const i = q ? n.indexOf(q) : -1;
  // 正規化で長さが変わる文字(合字など)があるときは、強調しない
  if (i < 0 || n.length !== text.length) return [{ text, match: false }];
  return [
    { text: text.slice(0, i), match: false },
    { text: text.slice(i, i + q.length), match: true },
    { text: text.slice(i + q.length), match: false },
  ].filter((p) => p.text !== "");
}
