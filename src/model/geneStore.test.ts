import { describe, expect, it } from "vitest";
import { createGeneStore } from "./geneStore";
import { spanArc, TAU } from "./geometry";
import { FICT_CHR, FICT_P1, FICT_P2, fictionalData, MG_CHR, realData } from "./fixtures.test-util";
import type { Gene, NeighborGene, Replicon } from "./types";

const symbols = (gs: readonly Gene[]) => gs.map((g) => g.symbol);

describe("MG1655 の初期20遺伝子", () => {
  it("20件すべてが染色体に入り、start の順に並ぶ", () => {
    const { store } = realData();
    const all = store.all(MG_CHR);
    expect(all).toHaveLength(20);
    expect(store.size()).toBe(40); // PCC 6803 の20件を含む(Q-18)
    expect(store.unplaced()).toHaveLength(0);
    const starts = all.map((g) => g.position.start);
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
    expect(all[0]!.symbol).toBe("araB"); // 68348 が最小
  });

  it("b番号と id で引ける(URL は b番号で指定する。SPEC.md 4章)", () => {
    const { store } = realData();
    expect(store.findByLocusTag("b0344")?.symbol).toBe("lacZ");
    expect(store.findById("init:groL")?.locusTag).toBe("b4143");
    expect(store.findByLocusTag("b9999")).toBeUndefined();
  });

  it("番号は大文字・小文字を区別せず、RefSeq の番号でも引ける。DNA 分子の集まりで絞れる(Q-18)", () => {
    const { store } = realData();
    expect(store.findByLocusTag("B0344")?.symbol).toBe("lacZ");
    const gyrA = store.findByLocusTag("slr0417")!;
    expect(store.findByLocusTag("SGL_RS14415")).toBe(gyrA);
    expect(store.findByLocusTag("slr0417", new Set([MG_CHR]))).toBeUndefined();
    expect(store.findByLocusTag("b0344", new Set(["synechocystis-pcc6803:chr"]))).toBeUndefined();
  });

  it("lac の範囲(361926〜367510)を引くと lacY・lacZ・lacI の3件", () => {
    const { store } = realData();
    expect(symbols(store.inArc(MG_CHR, 361926, 367510))).toEqual(["lacY", "lacZ", "lacI"]);
    // 一部でも重なれば入る: lacZ の終わりの1塩基だけ
    expect(symbols(store.inArc(MG_CHR, 366305, 366305))).toEqual(["lacZ"]);
    // lacZ と lacI の間(366306〜366427)には何もない
    expect(store.inArc(MG_CHR, 366306, 366427)).toEqual([]);
  });

  it("原点をまたぐ弧での問い合わせ(4,600,000〜100,000)", () => {
    const { store } = realData();
    // 末尾側には何もなく、先頭側の araB(68348〜)だけが入る
    expect(symbols(store.inArc(MG_CHR, 4_600_000, 100_000))).toEqual(["araB"]);
    // 環全体
    expect(store.inArc(MG_CHR, 1, 4641652)).toHaveLength(20);
  });

  it("present でない DNA 分子は引けない", () => {
    const { store } = realData();
    expect(() => store.all("ecoli-k12-mg1655:plasmid")).toThrow(/present な DNA 分子ではありません/);
  });
});

describe("架空データ(プラスミド2本、原点またぎ、重なり)", () => {
  it("DNA 分子ごとに分かれて入る", () => {
    const { store } = fictionalData();
    expect(symbols(store.all(FICT_CHR))).toEqual(["tstA", "tstB", "tstC", "tstE", "tstD"]);
    expect(symbols(store.all(FICT_P1))).toEqual(["tstF", "tstH", "tstG"]);
    expect(symbols(store.all(FICT_P2))).toEqual(["tstI", "tstK", "tstJ"]);
  });

  it("原点をまたぐ遺伝子は、末尾側からも先頭側からも引ける", () => {
    const { store } = fictionalData();
    expect(symbols(store.inArc(FICT_CHR, 999_500, 999_600))).toEqual(["tstD"]);
    expect(symbols(store.inArc(FICT_CHR, 1, 10))).toEqual(["tstD"]);
    // tstD(999000〜1500)と tstA(1000〜)が重なる場所
    expect(symbols(store.inArc(FICT_CHR, 1200, 1200))).toEqual(["tstA", "tstD"]);
    expect(symbols(store.inArc(FICT_P1, 100, 200))).toEqual(["tstG"]);
    // 問い合わせも原点をまたぐ: p2 の 4,900〜150 には tstI(100〜)と tstJ(4800〜200)
    expect(symbols(store.inArc(FICT_P2, 4900, 150))).toEqual(["tstI", "tstJ"]);
  });

  it("重なる遺伝子と、すぐ隣り合う遺伝子", () => {
    const { store } = fictionalData();
    // tstA(1000〜2500)と tstB(2400〜3800)は重なる
    expect(symbols(store.inArc(FICT_CHR, 2450, 2450))).toEqual(["tstA", "tstB"]);
    // tstB の終わり(3800)と tstC の始まり(3801)は隣り合うが重ならない
    expect(symbols(store.inArc(FICT_CHR, 3800, 3800))).toEqual(["tstB"]);
    expect(symbols(store.inArc(FICT_CHR, 3801, 3801))).toEqual(["tstC"]);
    // p2: tstI(100〜900)と tstK(850〜1500)が重なる
    expect(symbols(store.inArc(FICT_P2, 870, 880))).toEqual(["tstI", "tstK"]);
  });

  it("原点をまたぐ遺伝子の弧(5 kbp のプラスミドの tstJ: 4800〜200)", () => {
    const { store } = fictionalData();
    const tstJ = store.findById("test:tstJ")!;
    const arc = spanArc(tstJ.position!, 5000);
    expect(arc.start).toBeCloseTo((4799 / 5000) * TAU, 12);
    expect(arc.end).toBeCloseTo(TAU + (200 / 5000) * TAU, 12);
  });
});

describe("あとから周辺の遺伝子を足す(Q-13 に備える)", () => {
  const nbr = (id: string, start: number, end: number): NeighborGene => ({
    id,
    repliconId: MG_CHR,
    symbol: id,
    locusTag: null,
    synonyms: [],
    position: { start, end, strand: "+" },
    origin: "neighbor",
  });

  it("説明やタグのない遺伝子を足しても、範囲の問い合わせと並びが正しい", () => {
    const { store } = realData();
    // lacY の前、lacZ と lacI の間(重なり)、原点をまたぐ長い遺伝子
    store.add([nbr("n1", 360000, 361000), nbr("n2", 366300, 366500), nbr("n3", 4641000, 2000)]);
    expect(symbols(store.inArc(MG_CHR, 360500, 366400))).toEqual(["n1", "lacY", "lacZ", "n2"]);
    expect(symbols(store.inArc(MG_CHR, 1, 1))).toEqual(["n3"]);
    expect(store.all(MG_CHR)).toHaveLength(23);
    expect(store.findById("n2")?.origin).toBe("neighbor");
    // 足したあとも、もとの遺伝子は同じように引ける。並びは start の順なので、原点をまたぐ n3 は後ろ(DESIGN.md 4.6.3)
    expect(symbols(store.inArc(MG_CHR, 4_600_000, 100_000))).toEqual(["araB", "n3"]);
  });

  it("位置のない遺伝子は地図に置かず「位置不明」に入る", () => {
    const { store } = realData();
    store.add([{ ...nbr("n4", 1, 1), position: null }]);
    expect(store.unplaced().map((g) => g.id)).toEqual(["n4"]);
    expect(store.all(MG_CHR)).toHaveLength(20);
  });

  it("同じ id を足すとエラーになり、何も足されない", () => {
    const { store } = realData();
    expect(() => store.add([nbr("n5", 10, 20), nbr("init:lacZ", 30, 40)])).toThrow(/重複/);
    expect(store.findById("n5")).toBeUndefined();
  });

  it("長い遺伝子が先にあっても、範囲の問い合わせで漏れない", () => {
    const rep: Replicon = {
      id: "r",
      kind: "chromosome",
      name: "r",
      length: 100_000,
      circular: true,
      present: true,
      refSeqAccession: null,
    };
    const store = createGeneStore([rep]);
    const g = (id: string, start: number, end: number): NeighborGene => ({ ...nbr(id, start, end), repliconId: "r" });
    store.add([
      g("long", 100, 50_000),
      ...Array.from({ length: 50 }, (_, i) => g(`s${i}`, 200 + i * 10, 205 + i * 10)),
    ]);
    expect(symbols(store.inArc("r", 40_000, 40_000))).toEqual(["long"]);
  });
});
