import { describe, expect, it } from "vitest";
import mgTags from "../../public/tags/ecoli-k12-mg1655.json";
import {
  FAVORITES_TAG,
  parseTagIndex,
  TAG_VOCABULARY,
  tagIndexUrl,
  tagList,
  tagModeFromQuery,
  tagModeToQueryValue,
  tagsFromQuery,
  tagsOfGene,
  tagsToQueryValue,
  vocabularyFrom,
  withFavoritesTag,
} from "./tagIndex";
import { tagHitIds } from "../filter/tagFilter";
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

describe("URL の tagmode(SPEC.md 4章 F-05)", () => {
  it("and だけが AND。ほかの値・なしは OR", () => {
    expect(tagModeFromQuery("?tags=a,b&tagmode=and")).toBe("and");
    expect(tagModeFromQuery("?tags=a,b&tagmode=AND")).toBe("or");
    expect(tagModeFromQuery("?tags=a,b&tagmode=or")).toBe("or");
    expect(tagModeFromQuery("?tags=a,b")).toBe("or");
  });

  it("書くのは AND でタグが2つ以上のときだけ", () => {
    expect(tagModeToQueryValue("and", new Set(["a", "b"]))).toBe("and");
    expect(tagModeToQueryValue("and", new Set(["a"]))).toBeNull();
    expect(tagModeToQueryValue("and", new Set())).toBeNull();
    expect(tagModeToQueryValue("or", new Set(["a", "b"]))).toBeNull();
  });
});

describe("本物の索引で AND と OR(MG1655)", () => {
  const index = parseTagIndex(real(), "ecoli-k12-mg1655")!;
  const loci = [...index.byLocus.keys()];
  const genes = loci.map(neighbor);
  const tagsOf = (g: Gene) => tagsOfGene(g, index);
  const raw = (mgTags as { tags: Record<string, string[]> }).tags;
  const set = (id: string) => new Set(raw[id]);

  it("dna-replication と dna-repair: 索引から別に数えた共通部分・和と同じ", () => {
    const a = set("dna-replication");
    const b = set("dna-repair");
    const and = [...a].filter((l) => b.has(l)).length;
    const or = new Set([...a, ...b]).size;
    const sel = new Set(["dna-replication", "dna-repair"]);
    expect(tagHitIds(genes, sel, tagsOf, "and").size).toBe(and);
    expect(tagHitIds(genes, sel, tagsOf, "or").size).toBe(or);
    expect(and).toBeLessThan(or);
    expect(and).toBeGreaterThan(0);
  });

  it("dna-replication と transport: 索引で共通部分が0なら AND も0", () => {
    const a = set("dna-replication");
    const b = set("transport");
    expect([...a].filter((l) => b.has(l)).length).toBe(0);
    expect(tagHitIds(genes, new Set(["dna-replication", "transport"]), tagsOf, "and").size).toBe(0);
  });

  it("訪問者の遺伝子は自分のタグで、未分類も AND に入る", () => {
    const v = (tags: string[], id: string) => ({ ...visitor(tags), id }) as Gene;
    const g = [v(["DNA複製", "輸送"], "v1"), v(["DNA複製"], "v2"), v(["知らないタグ"], "v3")];
    expect([...tagHitIds(g, new Set(["dna-replication", "transport"]), tagsOf, "and")]).toEqual(["v1"]);
    expect([...tagHitIds(g, new Set(["unclassified", "transport"]), tagsOf, "and")]).toEqual([]);
    expect([...tagHitIds(g, new Set(["unclassified"]), tagsOf, "and")]).toEqual(["v3"]);
  });
});

describe("「お気に入り」タグ(F-11)", () => {
  const index = parseTagIndex(real(), "ecoli-k12-mg1655")!;
  const raw = (mgTags as { tags: Record<string, string[]> }).tags;
  const repl = raw["dna-replication"]!;
  const genes = [...index.byLocus.keys()].map(neighbor);
  // お気に入り: DNA 複製の遺伝子2つと、そうでない遺伝子1つ
  const other = [...index.byLocus.keys()].find((l) => !repl.includes(l))!;
  const fav = new Set([`ncbi:${repl[0]}`, `ncbi:${repl[1]}`, `ncbi:${other}`]);
  // MapView と同じ足し方: 遺伝子のタグに、お気に入りなら favorites を足す
  const tagsOf = (g: Gene) => (fav.has(g.id) ? [...tagsOfGene(g, index), FAVORITES_TAG.id] : tagsOfGene(g, index));

  it("URL の tags=favorites を読み、書くときは先頭に置く", () => {
    expect([...tagsFromQuery("?tags=favorites,transport")]).toEqual(["favorites", "transport"]);
    expect(tagsToQueryValue(new Set(["transport", "favorites"]))).toBe("favorites,transport");
    expect(tagsToQueryValue(new Set(["favorites"]))).toBe("favorites");
  });

  it("一覧: 件数 0 なら出さず、選んでいれば 0 でも出す。出すときはいちばん上", () => {
    const list = tagList(index, [], new Set());
    expect(withFavoritesTag(list, 0, new Set())).toBe(list);
    expect(withFavoritesTag(list, 0, new Set(["favorites"]))[0]).toEqual({ ...FAVORITES_TAG, count: 0 });
    expect(withFavoritesTag(list, 3, new Set())[0]).toEqual({ ...FAVORITES_TAG, count: 3 });
  });

  it("OR と AND はほかのタグと同じ", () => {
    expect(tagHitIds(genes, new Set(["favorites"]), tagsOf, "or")).toEqual(fav);
    const and = tagHitIds(genes, new Set(["favorites", "dna-replication"]), tagsOf, "and");
    expect([...and].sort()).toEqual([`ncbi:${repl[0]}`, `ncbi:${repl[1]}`].sort());
    const or = tagHitIds(genes, new Set(["favorites", "dna-replication"]), tagsOf, "or");
    expect(or.size).toBe(new Set(repl).size + 1);
  });
});
