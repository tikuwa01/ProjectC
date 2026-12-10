import { describe, expect, it } from "vitest";
import { realData } from "../model/fixtures.test-util";
import type { Gene, NeighborGene } from "../model/types";
import { matchIds, normalize, normalizeMemos, RANK, searchGenes, splitMatch } from "./search";

const { strains, store: genes } = realData();
/** 株の一覧の順・DNA 分子の順・ゲノム上の順 */
const all = (extra: Gene[] = []): Gene[] => [
  ...strains.flatMap((s) => s.replicons.filter((r) => r.present).flatMap((r) => genes.all(r.id))),
  ...extra,
];
const symbols = (q: string, extra: Gene[] = []) => searchGenes(all(extra), q).hits.map((h) => h.gene.symbol);
const neighbor = (symbol: string, locusTag: string, repliconId = "ecoli-k12-mg1655:chr"): NeighborGene => ({
  id: `ncbi:${locusTag}`,
  repliconId,
  symbol,
  locusTag,
  synonyms: [],
  position: { start: 100, end: 200, strand: "+" },
  origin: "neighbor",
});

describe("normalize", () => {
  it("全角・半角と大文字・小文字をそろえる", () => {
    expect(normalize(" ＬａｃＺ ")).toBe("lacz");
    expect(normalize("ＤＮＡジャイレース")).toBe("dnaジャイレース");
  });
});

describe("searchGenes(F-08)", () => {
  it("遺伝子名: 大文字・小文字を区別せず、完全一致が先", () => {
    const r = searchGenes(all(), "lacz");
    expect(r.hits[0]!.gene.symbol).toBe("lacZ");
    expect(r.hits[0]!.rank).toBe(RANK.exact);
  });

  it("2株にある名前は、株の一覧の順に2行", () => {
    const r = searchGenes(all(), "recA").hits.filter((h) => h.gene.symbol === "recA");
    expect(r.map((h) => h.gene.repliconId.split(":")[0])).toEqual(["ecoli-k12-mg1655", "synechocystis-pcc6803"]);
  });

  it("頭が一致: 遺伝子名の頭 → ほかの項目の頭 → 途中", () => {
    const r = searchGenes(all(), "lac").hits;
    expect(r.slice(0, 3).map((h) => h.gene.symbol)).toEqual(
      ["lacZ", "lacY", "lacI"].sort((a, b) => {
        const order = all().map((g) => g.symbol);
        return order.indexOf(a) - order.indexOf(b);
      }),
    );
    expect(r.every((h) => h.rank === RANK.symbolPrefix)).toBe(true);
  });

  it("別名(groEL)・タンパク質名・UniProt ID・番号でも見つかる", () => {
    expect(symbols("groEL")).toContain("groL");
    expect(symbols("DNAジャイレース")).toContain("gyrA");
    expect(symbols("p0aes4")).toContain("gyrA");
    expect(symbols("b0344")[0]).toBe("lacZ");
  });

  it("周辺の遺伝子は名前と番号で見つかり、同じ順位なら渡した順(初期データを先にしない。P5-1b)", () => {
    const thrA = neighbor("thrA", "b0002");
    expect(symbols("thrA", [thrA])).toEqual(["thrA"]);
    expect(symbols("b0002", [thrA])).toEqual(["thrA"]);
    // 「gyr」: 同じ順位(遺伝子名の頭)なら、先に渡した周辺の gyrB が初期データの gyrA より先
    const gyrB = neighbor("gyrB", "b3699");
    const r = searchGenes([gyrB, ...all()], "gyr").hits.map((h) => h.gene.symbol);
    expect(r.indexOf("gyrB")).toBeLessThan(r.indexOf("gyrA"));
  });

  it("20件で打ち切り、合計は数える。空の入力は何も出さない", () => {
    const many = Array.from({ length: 30 }, (_, i) => neighbor(`yzz${i}`, `bx${i}`));
    const r = searchGenes(all(many), "yzz");
    expect(r.hits).toHaveLength(20);
    expect(r.total).toBe(30);
    expect(searchGenes(all(), "  ").total).toBe(0);
  });

  it("同じ遺伝子は1回だけ", () => {
    const list = all();
    expect(searchGenes([...list, ...list], "lacZ").total).toBe(1);
  });
});

describe("splitMatch", () => {
  it("合った所を分ける(大文字・小文字は区別しない)", () => {
    expect(splitMatch("β-ガラクトシダーゼ", "ガラクト")).toEqual([
      { text: "β-", match: false },
      { text: "ガラクト", match: true },
      { text: "シダーゼ", match: false },
    ]);
    expect(splitMatch("lacZ", "LAC")).toEqual([
      { text: "lac", match: true },
      { text: "Z", match: false },
    ]);
    expect(splitMatch("lacZ", "xyz")).toEqual([{ text: "lacZ", match: false }]);
  });
});

describe("matchIds(F-08 の絞り込み)", () => {
  it("20件で打ち切らず、当てはまる id を全部返す。空の入力は null", () => {
    const many = Array.from({ length: 30 }, (_, i) => neighbor(`yzz${i}`, `bx${i}`));
    expect(matchIds(all(many), "yzz")!.size).toBe(30);
    expect(matchIds(all(), "  ")).toBeNull();
    expect([...matchIds(all(), "lacz")!]).toHaveLength(1);
  });
});

describe("メモに当てる(F-12・Q-39)", () => {
  const lacZ = all().find((g) => g.symbol === "lacZ")!;
  const memos = normalizeMemos([[lacZ.id, "実験ノート p.12: ＩＰＴＧで誘導"]]);

  it("名前などに合わず、メモに合えば最後の順位で、本文は返さない", () => {
    const r = searchGenes(all(), "iptg", undefined, memos);
    expect(r.hits.map((h) => h.gene.id)).toEqual([lacZ.id]);
    expect(r.hits[0]).toMatchObject({ rank: RANK.memo, matched: "", memo: true });
  });

  it("名前に合う遺伝子は名前の順位のまま(メモの印を付けない)", () => {
    const m = normalizeMemos([[lacZ.id, "lacz のメモ"]]);
    const h = searchGenes(all(), "lacz", undefined, m).hits[0]!;
    expect(h.rank).toBe(RANK.exact);
    expect(h.memo).toBeUndefined();
  });

  it("絞り込みにも入る。メモがなければ今までどおり", () => {
    expect(matchIds(all(), "ノート", memos)).toEqual(new Set([lacZ.id]));
    expect(matchIds(all(), "ノート")).toEqual(new Set());
    expect(normalizeMemos([[lacZ.id, "  "]]).size).toBe(0);
  });
});
