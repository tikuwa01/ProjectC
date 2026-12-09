import { describe, expect, it } from "vitest";
import { fictionalData, MG_CHR, realData } from "../model/fixtures.test-util";
import type { DetailedGene, Gene, PlacedGene } from "../model/types";
import { HIT_NUMBER_LIMIT, hitMustLimit, hitNumber, isHit, placedHits, ringHits, tagHitIds } from "./tagFilter";

const { store } = realData();
const L = 4_641_652;

const gene = (id: string, start: number, end: number, roleTags: string[] = ["a"]): PlacedGene =>
  ({
    id,
    repliconId: "r",
    symbol: id,
    locusTag: null,
    synonyms: [],
    position: { start, end, strand: "+" },
    origin: "initial",
    proteinName: null,
    alias: null,
    roleTags,
    description: null,
    uniprotId: null,
    uniprotCheck: "unchecked",
    positionCheck: null,
  }) satisfies DetailedGene;

/** テスト用: 遺伝子の手書きのタグをそのままタグとして引く(アプリは索引から引く。model/tagIndex.ts) */
const ownTags = (g: Gene) => (g.origin === "neighbor" ? [] : g.roleTags);

describe("タグのヒット(選んだタグのどれか)", () => {
  it("何も選ばなければ空。選んだタグのどれかを持つ遺伝子の id(または)", () => {
    const genes = [gene("x", 1, 2, ["a"]), gene("y", 3, 4, ["b"]), gene("z", 5, 6, ["c"])];
    expect(tagHitIds(genes, new Set(), ownTags).size).toBe(0);
    expect([...tagHitIds(genes, new Set(["a", "b"]), ownTags)].sort()).toEqual(["x", "y"]);
  });

  it("本物の初期データ: 「ラクトース分解」か「細胞分裂」", () => {
    const ids = tagHitIds(store.all(MG_CHR), new Set(["ラクトース分解", "細胞分裂"]), ownTags);
    const hits = placedHits(store.all(MG_CHR), ids).map((g) => g.symbol);
    expect(hits.sort()).toEqual(["ftsZ", "lacI", "lacY", "lacZ"]);
  });

  it("絞り込みがなければ、すべてヒット(isHit)。数える遺伝子はない(placedHits)", () => {
    expect(isHit(gene("x", 1, 2), null, null)).toBe(true);
    expect(placedHits([gene("x", 1, 2)], null, null)).toEqual([]);
  });
});

describe("タグの組み合わせ OR/AND(SPEC.md 4章 F-05)", () => {
  const genes = [
    gene("x", 1, 2, ["a", "b"]),
    gene("y", 3, 4, ["a"]),
    gene("z", 5, 6, ["b", "c"]),
    gene("w", 7, 8, ["a", "b", "c"]),
  ];
  it("AND は選んだタグを全部持つものだけ。OR とは結果が違う", () => {
    const sel = new Set(["a", "b"]);
    expect([...tagHitIds(genes, sel, ownTags, "or")].sort()).toEqual(["w", "x", "y", "z"]);
    expect([...tagHitIds(genes, sel, ownTags, "and")].sort()).toEqual(["w", "x"]);
    expect([...tagHitIds(genes, new Set(["a", "b", "c"]), ownTags, "and")]).toEqual(["w"]);
  });

  it("既定は OR。タグが1つならどちらも同じ。何も選ばなければ空", () => {
    expect(tagHitIds(genes, new Set(["a", "b"]), ownTags)).toEqual(
      tagHitIds(genes, new Set(["a", "b"]), ownTags, "or"),
    );
    expect(tagHitIds(genes, new Set(["c"]), ownTags, "and")).toEqual(tagHitIds(genes, new Set(["c"]), ownTags, "or"));
    expect(tagHitIds(genes, new Set(), ownTags, "and").size).toBe(0);
  });

  it("AND で全部を持つものがなければ空(0件)", () => {
    expect(tagHitIds([gene("y", 3, 4, ["a"]), gene("z", 5, 6, ["c"])], new Set(["a", "c"]), ownTags, "and").size).toBe(
      0,
    );
  });

  it("本物の初期データ: 「ラクトース分解」と「細胞分裂」を全部持つ遺伝子はない", () => {
    const sel = new Set(["ラクトース分解", "細胞分裂"]);
    expect(tagHitIds(store.all(MG_CHR), sel, ownTags, "and").size).toBe(0);
    expect(tagHitIds(store.all(MG_CHR), sel, ownTags, "or").size).toBe(4);
  });

  it("探す文字とは、AND でも「かつ」(isHit)", () => {
    const tags = tagHitIds(genes, new Set(["a", "b"]), ownTags, "and");
    expect(placedHits(genes, tags, new Set(["x", "y", "z"])).map((g) => g.id)).toEqual(["x"]);
  });
});

describe("並び(DESIGN.md 4.6.3)", () => {
  it("MG1655 の「ラクトース分解」: 3個が並び順", () => {
    const ids = tagHitIds(store.all(MG_CHR), new Set(["ラクトース分解"]), ownTags);
    const r = ringHits(MG_CHR, L, store.all(MG_CHR), ids);
    expect(r.hits.map((g) => g.symbol)).toEqual(["lacY", "lacZ", "lacI"]);
  });

  it("架空の株: プラスミドの原点をまたぐ遺伝子を含む並び(全部を選んでも、並び順のまま)", () => {
    const f = fictionalData();
    for (const r of f.strain.replicons) {
      if (!r.length) continue;
      const all = f.store.all(r.id);
      const h = ringHits(r.id, r.length, all, new Set(all.map((g) => g.id)));
      expect(h.hits).toEqual(all);
    }
  });
});

describe("書き方", () => {
  it("通し番号。番号を付けるのは50個まで(㊿)", () => {
    expect([1, 3, 20, 21, 35, 36, 50, 51].map(hitNumber)).toEqual(["①", "③", "⑳", "㉑", "㉟", "㊱", "㊿", "(51)"]);
    expect(HIT_NUMBER_LIMIT).toBe(50);
  });

  it("名前を重ねて出す上限は、画面の短い辺 ÷ 18(10〜50)。スマートフォン縦は20前後", () => {
    expect(hitMustLimit({ width: 390, height: 844 })).toBe(22);
    expect(hitMustLimit({ width: 915, height: 412 })).toBe(23);
    expect(hitMustLimit({ width: 1280, height: 800 })).toBe(44);
    expect(hitMustLimit({ width: 1920, height: 1080 })).toBe(50);
    expect(hitMustLimit({ width: 120, height: 120 })).toBe(10);
  });
});

describe("探す文字の絞り込み(F-08)と、タグとの組み合わせ", () => {
  const nb = (id: string, start: number): PlacedGene =>
    ({ ...gene(id, start, start + 5), origin: "neighbor" }) as unknown as PlacedGene;
  const a = gene("a", 10, 20);
  const b = gene("b", 30, 40);
  const c = nb("c", 50);
  it("探す文字だけ: 当てはまる遺伝子がヒット。周辺の遺伝子もヒットになり、番号にも入る", () => {
    const search = new Set(["a", "c"]);
    expect(isHit(b, null, search)).toBe(false);
    expect(isHit(c, null, search)).toBe(true);
    expect(ringHits("r", 100, [a, b, c], null, search).hits.map((g) => g.id)).toEqual(["a", "c"]);
  });
  it("両方: 両方に当てはまるものだけ(かつ)。番号はその中で振り直す", () => {
    const search = new Set(["a", "b", "c"]);
    expect(placedHits([a, b, c], new Set(["a"]), search).map((g) => g.id)).toEqual(["a"]);
    expect(ringHits("r", 100, [a, b, c], new Set(["b", "c"]), search).hits.map((g) => g.id)).toEqual(["b", "c"]);
  });
  it("タグだけ: 周辺の遺伝子もタグのヒットになれる(全遺伝子のタグ。P5-1b)", () => {
    expect(placedHits([a, b, c], new Set(["c"]), null).map((g) => g.id)).toEqual(["c"]);
  });
});
