import { describe, expect, it } from "vitest";
import mgTags from "../../public/tags/ecoli-k12-mg1655.json";
import {
  parseTagIndex,
  TAG_VOCABULARY,
  tagIndexUrl,
  tagList,
  tagsFromQuery,
  tagsOfGene,
  tagsToQueryValue,
  vocabularyFrom,
} from "./tagIndex";
import type { Gene } from "./types";

/** 本物の索引(MG1655)。読む関数が中身を変えないことも確かめるため、毎回写しを渡す */
const real = () => structuredClone(mgTags) as unknown;

const neighbor = (locusTag: string): Gene => ({
  id: `ncbi:${locusTag}`,
  repliconId: "x:chr",
  symbol: locusTag,
  locusTag,
  synonyms: [],
  position: { start: 1, end: 2, strand: "+" },
  origin: "neighbor",
});
const visitor = (roleTags: string[]): Gene => ({
  id: "v1",
  repliconId: "x:chr",
  symbol: "v",
  locusTag: null,
  synonyms: [],
  position: { start: 1, end: 2, strand: "+" },
  origin: "visitor",
  proteinName: null,
  alias: null,
  roleTags,
  description: null,
  uniprotId: null,
  uniprotCheck: "unchecked",
  positionCheck: null,
});

describe("タグの語彙(data/role-tag-map.json)", () => {
  it("どのタグにも ID があり、未分類は最後", () => {
    expect(TAG_VOCABULARY.tags.length).toBeGreaterThan(40);
    expect(TAG_VOCABULARY.tags.at(-1)).toEqual({ id: "unclassified", name: "未分類" });
    expect(TAG_VOCABULARY.idByName.get("DNA複製")).toBe("dna-replication");
  });
});

describe("索引のファイルを読む", () => {
  it("MG1655: b0344(lacZ)は「ラクトース分解」、件数はファイルの行の長さ", () => {
    const index = parseTagIndex(real(), "ecoli-k12-mg1655")!;
    expect(index.byLocus.get("b0344")).toContain("lactose-catabolism");
    expect(tagsOfGene(neighbor("b0344"), index)).toContain("lactose-catabolism");
    const raw = real() as { tags: Record<string, string[]> };
    expect(index.counts.get("transport")).toBe(raw.tags.transport!.length);
  });

  it("別の株のファイル・形の違うファイルは読まない。語彙にない ID は捨てる", () => {
    expect(parseTagIndex(real(), "synechocystis-pcc6803")).toBeNull();
    expect(parseTagIndex({ meta: { strainId: "s" }, tags: [] }, "s")).toBeNull();
    expect(parseTagIndex({ meta: { strainId: "s" }, tags: { a: [1] } }, "s")).toBeNull();
    const idx = parseTagIndex({ meta: { strainId: "s" }, tags: { "no-such": ["b1"], transport: ["b1", "b1"] } }, "s")!;
    expect(idx.byLocus.get("b1")).toEqual(["transport"]);
    expect(idx.counts.get("transport")).toBe(1);
  });

  it("URL", () => {
    expect(tagIndexUrl("/", "ecoli-k12-mg1655")).toBe("/tags/ecoli-k12-mg1655.json");
    expect(tagIndexUrl("/app", "a b")).toBe("/app/tags/a%20b.json");
  });
});

describe("遺伝子のタグ", () => {
  it("索引にない遺伝子・索引を読んでいない株は空", () => {
    expect(tagsOfGene(neighbor("zzz"), parseTagIndex(real(), "ecoli-k12-mg1655")!)).toEqual([]);
    expect(tagsOfGene(neighbor("b0344"), undefined)).toEqual([]);
  });

  it("訪問者の追加は自分のタグ(名前 → ID)。どれも引けなければ未分類", () => {
    expect(tagsOfGene(visitor(["DNA複製", "輸送", "DNA複製"]), undefined)).toEqual(["dna-replication", "transport"]);
    expect(tagsOfGene(visitor(["知らないタグ"]), undefined)).toEqual(["unclassified"]);
  });
});

describe("タグの一覧", () => {
  const vocab = vocabularyFrom({
    unknownTag: "未分類",
    unknownTagId: "unclassified",
    tags: [
      { id: "a", tag: "あ" },
      { id: "b", tag: "い" },
      { id: "c", tag: "う" },
    ],
  });
  const index = parseTagIndex(
    { meta: { strainId: "s" }, tags: { a: ["1"], b: ["1", "2"], unclassified: ["3", "4", "5"] } },
    "s",
    vocab,
  )!;
  it("件数の多い順。未分類は件数に関係なくいつも最後。件数0のタグは出さない", () => {
    expect(tagList(index, [], new Set(), vocab).map((t) => `${t.id}:${t.count}`)).toEqual([
      "b:2",
      "a:1",
      "unclassified:3",
    ]);
  });
  it("選んでいるタグは、この株で0個でも出す。訪問者の追加を足す", () => {
    const v = { ...visitor(["あ"]) } as Gene;
    expect(tagList(index, [v], new Set(["c"]), vocab).map((t) => `${t.id}:${t.count}`)).toEqual([
      "a:2",
      "b:2",
      "c:0",
      "unclassified:3",
    ]);
  });
  it("索引がまだなければ空", () => {
    expect(tagList(undefined, [], new Set(), vocab)).toEqual([]);
  });
});

describe("URL の tags", () => {
  it("知らない ID は無視。書くときは対応表の並び", () => {
    expect([...tagsFromQuery("?strain=x&tags=transport,nope,dna-replication")]).toEqual([
      "transport",
      "dna-replication",
    ]);
    expect(tagsFromQuery("?strain=x").size).toBe(0);
    expect(tagsToQueryValue(new Set(["transport", "dna-replication"]))).toBe("dna-replication,transport");
    expect(tagsToQueryValue(new Set())).toBeNull();
  });
});
