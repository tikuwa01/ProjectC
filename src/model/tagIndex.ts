// タグの索引(P5-1b。DESIGN.md 7.11): 株ごとの「タグの ID → 遺伝子の番号」のファイル(public/tags/<株の id>.json)を読み、
// 遺伝子のタグ(ID)を引けるようにする。タグの名前と並びは data/role-tag-map.json から。

import roleTagMap from "../../data/role-tag-map.json";
import type { Gene } from "./types";

export interface TagInfo {
  id: string;
  name: string;
}

export interface TagVocabulary {
  /** 対応表の並び(未分類を最後に含む) */
  tags: readonly TagInfo[];
  byId: ReadonlyMap<string, TagInfo>;
  /** 日本語の名前 → ID(訪問者の追加のタグを引くため) */
  idByName: ReadonlyMap<string, string>;
  unclassifiedId: string;
}

export function vocabularyFrom(map: {
  unknownTag: string;
  unknownTagId?: string;
  tags: { id?: string; tag: string }[];
}): TagVocabulary {
  const unclassifiedId = map.unknownTagId ?? "unclassified";
  const tags: TagInfo[] = [
    ...map.tags.flatMap((t) => (t.id ? [{ id: t.id, name: t.tag }] : [])),
    { id: unclassifiedId, name: map.unknownTag },
  ];
  return {
    tags,
    byId: new Map(tags.map((t) => [t.id, t])),
    idByName: new Map(tags.map((t) => [t.name, t.id])),
    unclassifiedId,
  };
}

/** アプリのタグの語彙 */
export const TAG_VOCABULARY: TagVocabulary = vocabularyFrom(roleTagMap);

/** 未分類の一言(SPEC.md 4章 F-05) */
export const UNCLASSIFIED_NOTE =
  "未分類: UniProt に、タグにできるキーワードや GO がない遺伝子(働きが分からないとは限りません)";

/** 1株の索引: 遺伝子の番号 → タグの ID と、タグごとの件数 */
export interface StrainTagIndex {
  byLocus: ReadonlyMap<string, readonly string[]>;
  counts: ReadonlyMap<string, number>;
}

export function tagIndexUrl(base: string, strainId: string): string {
  return `${base.endsWith("/") ? base : base + "/"}tags/${encodeURIComponent(strainId)}.json`;
}

/** ファイル → 索引。形が違う・別の株のファイルなら null。語彙にないタグの ID は捨てる */
export function parseTagIndex(doc: unknown, strainId: string, vocab = TAG_VOCABULARY): StrainTagIndex | null {
  if (typeof doc !== "object" || doc === null) return null;
  const { meta, tags } = doc as { meta?: { strainId?: unknown }; tags?: unknown };
  if (!meta || meta.strainId !== strainId || typeof tags !== "object" || tags === null || Array.isArray(tags))
    return null;
  const byLocus = new Map<string, string[]>();
  const counts = new Map<string, number>();
  for (const [id, loci] of Object.entries(tags as Record<string, unknown>)) {
    if (!Array.isArray(loci) || !loci.every((l) => typeof l === "string")) return null;
    if (!vocab.byId.has(id)) continue;
    let n = 0;
    for (const l of loci as string[]) {
      const list = byLocus.get(l);
      if (list) {
        if (!list.includes(id)) list.push(id);
        else continue;
      } else byLocus.set(l, [id]);
      n++;
    }
    counts.set(id, n);
  }
  return { byLocus, counts };
}

/**
 * 遺伝子のタグの ID。索引にある番号は索引から、訪問者の追加は自分のタグ(名前 → ID。どれも引けなければ未分類)。
 * 索引を読んでいない株・索引にない遺伝子は空
 */
export function tagsOfGene(g: Gene, index: StrainTagIndex | undefined, vocab = TAG_VOCABULARY): readonly string[] {
  if (g.origin === "visitor") {
    const ids = [...new Set(g.roleTags.flatMap((t) => vocab.idByName.get(t) ?? []))];
    return ids.length > 0 ? ids : [vocab.unclassifiedId];
  }
  return (g.locusTag && index?.byLocus.get(g.locusTag)) || [];
}

export interface TagCount {
  id: string;
  name: string;
  count: number;
}

/**
 * タグの一覧(F-05): 件数の多い順、同じ件数は名前順、未分類はいつも最後。件数0のタグは出さないが、
 * 選んでいるタグは件数0でも出す。extra は索引にない遺伝子(訪問者の追加)
 */
export function tagList(
  index: StrainTagIndex | undefined,
  extra: readonly Gene[],
  selected: ReadonlySet<string>,
  vocab = TAG_VOCABULARY,
): TagCount[] {
  const counts = new Map(index?.counts ?? []);
  for (const g of extra)
    if (g.origin === "visitor") for (const id of tagsOfGene(g, index, vocab)) counts.set(id, (counts.get(id) ?? 0) + 1);
  for (const id of selected) if (vocab.byId.has(id) && !counts.has(id)) counts.set(id, 0);
  const last = (id: string) => (id === vocab.unclassifiedId ? 1 : 0);
  return [...counts]
    .filter(([id, n]) => n > 0 || selected.has(id))
    .map(([id, count]) => ({ id, name: vocab.byId.get(id)?.name ?? id, count }))
    .sort((a, b) => last(a.id) - last(b.id) || b.count - a.count || a.name.localeCompare(b.name, "ja"));
}

/**
 * 「お気に入り」タグ(F-11。SPEC.md 4章): 語彙の外の特別なタグ。当てはまるのは、開いた人のブラウザに保存した
 * お気に入り(中身は URL に入らない)。ほかのタグと同じ決まり(OR/AND・URL・探すと「かつ」)
 */
export const FAVORITES_TAG: TagInfo = { id: "favorites", name: "★ お気に入り" };

/** タグの一覧のいちばん上に「お気に入り」を足す(件数 0 なら出さない。選んでいれば件数 0 でも出す) */
export function withFavoritesTag(list: TagCount[], count: number, selected: ReadonlySet<string>): TagCount[] {
  if (count === 0 && !selected.has(FAVORITES_TAG.id)) return list;
  return [{ ...FAVORITES_TAG, count }, ...list];
}

/** URL の tags の値 → 選んだタグ(知らない ID は無視。SPEC.md 4章) */
export function tagsFromQuery(search: string, vocab = TAG_VOCABULARY): Set<string> {
  const raw = new URLSearchParams(search).get("tags");
  if (!raw) return new Set();
  return new Set(raw.split(",").filter((id) => id === FAVORITES_TAG.id || vocab.byId.has(id)));
}

/** 選んだタグ → URL の tags の値(「お気に入り」を先に、あとは対応表の並び。空なら null) */
export function tagsToQueryValue(selected: ReadonlySet<string>, vocab = TAG_VOCABULARY): string | null {
  const ids = [
    ...(selected.has(FAVORITES_TAG.id) ? [FAVORITES_TAG.id] : []),
    ...vocab.tags.filter((t) => selected.has(t.id)).map((t) => t.id),
  ];
  return ids.length > 0 ? ids.join(",") : null;
}

/** URL の tagmode の値 → 組み合わせ(`and` だけが AND。ほかの値・なしは OR。SPEC.md 4章) */
export function tagModeFromQuery(search: string): "or" | "and" {
  return new URLSearchParams(search).get("tagmode") === "and" ? "and" : "or";
}

/** 組み合わせ → URL の tagmode の値。AND でタグが2つ以上のときだけ "and"(OR は既定なので付けない) */
export function tagModeToQueryValue(mode: "or" | "and", selected: ReadonlySet<string>): string | null {
  return mode === "and" && selected.size > 1 ? "and" : null;
}

export interface TagIndexLoader {
  get(strainId: string): StrainTagIndex | undefined;
  /** 読み終える(読めなかった)のを待つ。まだなら読み始める */
  ensure(strainId: string): Promise<void>;
}

export function createTagIndexLoader(options: {
  base: string;
  fetch: (url: string) => Promise<{ ok: boolean; json(): Promise<unknown> }>;
  onLoaded: () => void;
}): TagIndexLoader {
  const pending = new Map<string, Promise<void>>();
  const done = new Map<string, StrainTagIndex>();
  return {
    get: (id) => done.get(id),
    ensure(strainId) {
      const known = pending.get(strainId);
      if (known) return known;
      const p = options
        .fetch(tagIndexUrl(options.base, strainId))
        .then((res) => (res.ok ? res.json() : null))
        .then((doc) => {
          const index = doc === null ? null : parseTagIndex(doc, strainId);
          if (!index) return;
          done.set(strainId, index);
          options.onLoaded();
        })
        // 読めなかったときは、タグの一覧が空のまま(エラーは出さない)
        .catch(() => {});
      pending.set(strainId, p);
      return p;
    },
  };
}
