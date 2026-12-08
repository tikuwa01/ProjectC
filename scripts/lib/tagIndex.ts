// タグの索引(P5-1b。DESIGN.md 7.11)。株ごとに「タグの ID → 遺伝子の番号の一覧」を作る。画面を使わない純粋な関数。
// 置き場所は public/tags/<株の id>.json(ビルドでそのまま配信される)。番号と ID だけで、説明の文は入れない。

import { TAG_ID, type RoleTagMap } from "./annotations.js";

export const TAG_INDEX_NOTE =
  "タグの索引(タグの ID → 遺伝子の番号)。npm run tags が全遺伝子の詳細と初期データから作る。手で直さない(DESIGN.md 7.11)";

export interface TagIndexMeta {
  strainId: string;
  /** 対応表の版(role-tag-map.json の version) */
  roleTagMap: string;
  /** 材料(人が読むため) */
  sources: string[];
  note: string;
}

export interface TagIndexDoc {
  meta: TagIndexMeta;
  /** タグの ID → 遺伝子の番号(周辺の遺伝子のファイルの並び)。遺伝子が0個のタグは入れない */
  tags: Record<string, string[]>;
}

export interface TagIndexInput {
  strainId: string;
  map: RoleTagMap;
  /** 地図に出る遺伝子の番号(DNA 分子の順、各分子の中はゲノム上の順) */
  locusTags: readonly string[];
  /** 初期データの手書きのタグ(番号 → 日本語のタグ。詳細パネルと同じ) */
  initial: ReadonlyMap<string, readonly string[]>;
  /** 全遺伝子の詳細の role_tags(番号 → 日本語のタグ。UniProt の項目がない遺伝子は入れない) */
  annotations: ReadonlyMap<string, readonly string[]>;
  sources: string[];
}

/** 日本語のタグ → ID(未分類を含む)。ID のない表はエラー */
export function tagIdsByName(map: RoleTagMap): Map<string, string> {
  if (!map.unknownTagId) throw new Error("role-tag-map.json に unknownTagId がありません");
  const out = new Map<string, string>([[map.unknownTag, map.unknownTagId]]);
  for (const t of map.tags) {
    if (!t.id) throw new Error(`role-tag-map.json: ${t.tag} に id がありません`);
    out.set(t.tag, t.id);
  }
  return out;
}

/**
 * 索引を作る。遺伝子のタグは、初期データの番号なら手書きのタグ、そうでなければ全遺伝子の詳細の role_tags、
 * どちらもなければ(UniProt の項目がない遺伝子)未分類。タグの並びは対応表の順、未分類は最後
 */
export function buildTagIndex(input: TagIndexInput): TagIndexDoc {
  const ids = tagIdsByName(input.map);
  const order = [...input.map.tags.map((t) => t.id!), input.map.unknownTagId!];
  const lists = new Map<string, string[]>(order.map((id) => [id, []]));
  for (const locus of input.locusTags) {
    const names = input.initial.get(locus) ?? input.annotations.get(locus);
    const tagNames = names && names.length > 0 ? names : [input.map.unknownTag];
    for (const name of new Set(tagNames)) {
      const id = ids.get(name);
      if (!id) throw new Error(`${input.strainId} ${locus}: 対応表にないタグです: ${name}`);
      lists.get(id)!.push(locus);
    }
  }
  const tags: Record<string, string[]> = {};
  for (const id of order) if (lists.get(id)!.length > 0) tags[id] = lists.get(id)!;
  return {
    meta: { strainId: input.strainId, roleTagMap: input.map.version, sources: input.sources, note: TAG_INDEX_NOTE },
    tags,
  };
}

/** ファイルの中身(1タグ1行。同じ入力からは同じ文字列) */
export function formatTagIndex(doc: TagIndexDoc): string {
  const rows = Object.entries(doc.tags).map(([id, loci]) => `    ${JSON.stringify(id)}: ${JSON.stringify(loci)}`);
  return `{\n  "meta": ${JSON.stringify(doc.meta)},\n  "tags": {\n${rows.join(",\n")}\n  }\n}\n`;
}

const META_KEYS = ["strainId", "roleTagMap", "sources", "note"];
/** 遺伝子の番号の形(英数字と _ . -) */
const LOCUS = /^[A-Za-z0-9_.-]{1,40}$/;

/** 配信してよい形か(漏洩ガード用)。問題があればその理由、なければ null */
export function tagIndexProblem(content: string): string | null {
  let doc: unknown;
  try {
    doc = JSON.parse(content);
  } catch {
    return "JSON として読めません";
  }
  if (typeof doc !== "object" || doc === null) return "形が違います";
  const keys = Object.keys(doc);
  if (keys.length !== 2 || !keys.includes("meta") || !keys.includes("tags")) return "meta と tags だけを持つこと";
  const { meta, tags } = doc as { meta: unknown; tags: unknown };
  if (typeof meta !== "object" || meta === null) return "meta の形が違います";
  const extra = Object.keys(meta).filter((k) => !META_KEYS.includes(k));
  if (extra.length > 0) return `meta に許していない項目があります: ${extra.join(", ")}`;
  if (typeof tags !== "object" || tags === null || Array.isArray(tags)) return "tags の形が違います";
  for (const [id, loci] of Object.entries(tags)) {
    if (!TAG_ID.test(id)) return `タグの ID の形が違います: ${id}`;
    if (!Array.isArray(loci) || !loci.every((l) => typeof l === "string" && LOCUS.test(l))) {
      return `${id}: 遺伝子の番号の一覧だけを持つこと`;
    }
  }
  return null;
}
