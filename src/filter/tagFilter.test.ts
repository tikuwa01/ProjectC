import { describe, expect, it } from "vitest";
import { fictionalData, MG_CHR, realData, SYN } from "../model/fixtures.test-util";
import type { DetailedGene, PlacedGene } from "../model/types";
import { hitNumber, isHit, placedHits, ringHits, tagCounts } from "./tagFilter";

const { genes, store } = realData();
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

describe("タグの一覧", () => {
  it("MG1655: 件数の多い順、同じ件数は名前順。3個のタグが先頭", () => {
    const counts = tagCounts(genes.filter((g) => g.repliconId === MG_CHR));
    expect(counts.slice(0, 3).map((c) => c.count)).toEqual([3, 3, 3]);
    expect(counts.map((c) => c.tag)).toContain("ラクトース分解");
    for (let i = 1; i < counts.length; i++) expect(counts[i - 1]!.count).toBeGreaterThanOrEqual(counts[i]!.count);
  });

  it("PCC 6803: 「光合成」が5個でいちばん多い", () => {
    const counts = tagCounts(genes.filter((g) => g.repliconId.startsWith(`${SYN}:`)));
    expect(counts[0]).toEqual({ tag: "光合成", count: 5 });
  });

  it("周辺の遺伝子は数えず、同じ遺伝子の同じタグは1回だけ", () => {
    const n = { ...gene("n", 1, 2), origin: "neighbor" } as unknown as PlacedGene;
    expect(tagCounts([gene("x", 1, 2, ["a", "a", "b"]), n])).toEqual([
      { tag: "a", count: 1 },
      { tag: "b", count: 1 },
    ]);
  });
});

describe("ヒット(選んだタグのどれか)", () => {
  it("何も選ばなければ、すべてヒット", () => {
    expect(isHit(gene("x", 1, 2), new Set())).toBe(true);
  });

  it("「または」で合わせる", () => {
    const sel = new Set(["ラクトース分解", "細胞分裂"]);
    const hits = placedHits(store.all(MG_CHR), sel).map((g) => g.symbol);
    expect(hits.sort()).toEqual(["ftsZ", "lacI", "lacY", "lacZ"]);
  });
});

describe("並び(DESIGN.md 4.6.3)", () => {
  it("MG1655 の「ラクトース分解」: 3個が並び順", () => {
    const r = ringHits(MG_CHR, L, store.all(MG_CHR), new Set(["ラクトース分解"]));
    expect(r.hits.map((g) => g.symbol)).toEqual(["lacY", "lacZ", "lacI"]);
  });

  it("架空の株: プラスミドの原点をまたぐ遺伝子を含む並び", () => {
    const f = fictionalData();
    for (const r of f.strain.replicons) {
      if (!r.length) continue;
      const all = f.store.all(r.id);
      const h = ringHits(r.id, r.length, all, new Set());
      // 何も選ばなければ全部がヒット(並び順のまま)
      expect(h.hits).toEqual(all);
    }
  });
});

describe("書き方", () => {
  it("通し番号", () => {
    expect([1, 3, 20, 21, 35, 36, 50, 51].map(hitNumber)).toEqual(["①", "③", "⑳", "㉑", "㉟", "㊱", "㊿", "(51)"]);
  });
});

describe("探す文字の絞り込み(F-08)と、タグとの組み合わせ", () => {
  const nb = (id: string, start: number): PlacedGene =>
    ({ ...gene(id, start, start + 5), origin: "neighbor" }) as unknown as PlacedGene;
  const a = gene("a", 10, 20, ["DNA複製"]);
  const b = gene("b", 30, 40, ["光合成"]);
  const c = nb("c", 50);
  it("探す文字だけ: 当てはまる遺伝子がヒット。周辺の遺伝子もヒットになり、番号にも入る", () => {
    const search = new Set(["a", "c"]);
    expect(isHit(b, new Set(), search)).toBe(false);
    expect(isHit(c, new Set(), search)).toBe(true);
    expect(ringHits("r", 100, [a, b, c], new Set(), search).hits.map((g) => g.id)).toEqual(["a", "c"]);
  });
  it("両方: 両方に当てはまるものだけ(かつ)。番号はその中で振り直す", () => {
    const search = new Set(["a", "b", "c"]);
    expect(placedHits([a, b, c], new Set(["DNA複製"]), search).map((g) => g.id)).toEqual(["a"]);
    expect(ringHits("r", 100, [a, b, c], new Set(["光合成"]), search).hits.map((g) => g.id)).toEqual(["b"]);
  });
  it("探す文字がなければ、今までどおり(タグだけ・周辺の遺伝子は数えない)", () => {
    expect(placedHits([a, b, c], new Set()).map((g) => g.id)).toEqual(["a", "b"]);
    expect(placedHits([a, b, c], new Set(["DNA複製"]), null).map((g) => g.id)).toEqual(["a"]);
  });
});
