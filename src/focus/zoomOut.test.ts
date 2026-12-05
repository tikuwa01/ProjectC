import { describe, expect, it } from "vitest";
import { LIST, type Focus } from "./focus";
import { zoomOutPath, zoomOutStep } from "./zoomOut";

const GENE: Focus = { kind: "gene", strainId: "s", geneId: "g" };
const STRAIN: Focus = { kind: "strain", strainId: "s" };
const m = (bp: number, ratio: number) => ({ geneBpPerPx: () => bp, strainRatio: () => ratio });

describe("zoomOutStep(引いたら注目点を親へ。Q-20 案B)", () => {
  it("遺伝子: 灰色の遺伝子が消える所(50 塩基/px)の 1.5倍(75)を越えたら株へ", () => {
    expect(zoomOutStep(GENE, m(10, 50))).toBeNull();
    expect(zoomOutStep(GENE, m(74, 50))).toBeNull();
    expect(zoomOutStep(GENE, m(76, 50))).toEqual(STRAIN);
  });

  it("株: 株の視点より 1.5倍引いたら一覧へ。寄っているときは何もしない", () => {
    expect(zoomOutStep(STRAIN, m(0, 1))).toBeNull();
    expect(zoomOutStep(STRAIN, m(0, 30))).toBeNull();
    expect(zoomOutStep(STRAIN, m(0, 0.7))).toBeNull();
    expect(zoomOutStep(STRAIN, m(0, 0.6))).toEqual(LIST);
  });

  it("一覧はそれ以上戻らない。測れないとき(null)は動かさない", () => {
    expect(zoomOutStep(LIST, m(1e9, 0))).toBeNull();
    expect(zoomOutStep(GENE, { geneBpPerPx: () => null, strainRatio: () => 0 })).toBeNull();
  });
});

describe("zoomOutPath", () => {
  it("一気に引いたら2段まとめて戻る", () => {
    expect(zoomOutPath(GENE, m(1e5, 0.3))).toEqual([STRAIN, LIST]);
  });
  it("遺伝子の段だけ越えたら株まで", () => {
    expect(zoomOutPath(GENE, m(1e4, 3))).toEqual([STRAIN]);
  });
  it("越えていなければ空", () => {
    expect(zoomOutPath(GENE, m(5, 300))).toEqual([]);
  });
});
