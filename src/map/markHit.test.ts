import { describe, expect, it } from "vitest";
import type { DrawnMark } from "./drawGenes";
import { MARK_HIT_PAD, markAt, markDistance } from "./hitTest";

const C = { x: 0, y: 0 };
/** 半径 100〜108 の目盛り(12時を 0 に時計回り)。幅はラジアン */
const mark = (geneId: string, mid: number, width = 0.02, clickable = true): DrawnMark => ({
  geneId,
  repliconId: "r",
  center: C,
  r0: 100,
  r1: 108,
  a0: mid - width / 2,
  a1: mid + width / 2,
  clickable,
});
/** 角度 a・半径 r の画面の点 */
const at = (a: number, r: number) => ({ x: r * Math.sin(a), y: -r * Math.cos(a) });

describe("markDistance", () => {
  it("目盛りの中は 0、外は半径の向き・角度の向きの距離", () => {
    expect(markDistance(mark("a", 0), at(0, 104))).toBe(0);
    expect(markDistance(mark("a", 0), at(0, 113))).toBeCloseTo(5, 6);
    // 角度で 0.01 + 0.05 ラジアン外 → 半径 104 で約 5.2px
    expect(markDistance(mark("a", 0), at(0.06, 104))).toBeCloseTo(0.05 * 104, 6);
  });
  it("12時(0 と 2π の境目)をまたいでも測れる", () => {
    expect(markDistance(mark("a", 0.005), at(Math.PI * 2 - 0.004, 104))).toBe(0);
  });
});

describe("markAt(マウスと指で広さを分ける、密集ではいちばん近い1つ)", () => {
  const marks = [mark("a", 0), mark("b", 0.1), mark("c", 0.4, 0.02, false)];
  it("マウスは 3px 外れると押せない。指は 10px まで押せる", () => {
    const p = at(0, 113); // 外側へ 5px
    expect(markAt(marks, p, MARK_HIT_PAD.mouse)).toBeUndefined();
    expect(markAt(marks, p, MARK_HIT_PAD.touch)?.geneId).toBe("a");
  });
  it("範囲に2つ入ったら、近い方", () => {
    const dense = [mark("a", 0), mark("b", 0.04)];
    expect(markAt(dense, at(0.027, 104), MARK_HIT_PAD.touch)?.geneId).toBe("b");
    expect(markAt(dense, at(0.012, 104), MARK_HIT_PAD.touch)?.geneId).toBe("a");
  });
  it("重なった帯の中では、真ん中に近い方", () => {
    const overlap = [mark("a", 0, 0.1), mark("b", 0.03, 0.1)];
    expect(markAt(overlap, at(0.028, 104), 0)?.geneId).toBe("b");
  });
  it("押せない目盛り(周辺の遺伝子など)は選ばない", () => {
    expect(markAt(marks, at(0.4, 104), MARK_HIT_PAD.touch)).toBeUndefined();
  });
});
