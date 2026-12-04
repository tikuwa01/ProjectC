import { describe, expect, it } from "vitest";
import {
  angleToPoint,
  arcLengthPx,
  bpToAngle,
  linearSegments,
  spanArc,
  spanLength,
  TAU,
  wrapsOrigin,
} from "./geometry";

const MG = 4641652;

describe("bpToAngle", () => {
  it("座標1は0(真上)、真ん中はπ", () => {
    expect(bpToAngle(1, MG)).toBe(0);
    expect(bpToAngle(1000 / 2 + 1, 1000)).toBeCloseTo(Math.PI, 12);
  });

  it("lacZ(363231)の角度が手計算と合う", () => {
    expect(bpToAngle(363231, MG)).toBeCloseTo((363230 / 4641652) * 2 * Math.PI, 12);
  });
});

describe("angleToPoint", () => {
  it("0は真上、π/2は右(キャンバスの y は下向き)", () => {
    const top = angleToPoint(0, 0, 10, 0);
    expect(top.x).toBeCloseTo(0);
    expect(top.y).toBeCloseTo(-10);
    const right = angleToPoint(0, 0, 10, Math.PI / 2);
    expect(right.x).toBeCloseTo(10);
    expect(right.y).toBeCloseTo(0);
  });
});

describe("spanLength と spanArc", () => {
  it("lacZ(363231〜366305): 長さ 3075 bp、弧は始まりから終わりの塩基まで", () => {
    const lacZ = { start: 363231, end: 366305 };
    expect(spanLength(lacZ, MG)).toBe(3075);
    const arc = spanArc(lacZ, MG);
    expect(arc.start).toBeCloseTo((363230 / MG) * TAU, 12);
    expect(arc.end).toBeCloseTo((366305 / MG) * TAU, 12);
    expect(arc.mid).toBeCloseTo(((363230 + 366305) / 2 / MG) * TAU, 12);
  });

  it("原点をまたぐ弧: end は 2π を超え、真ん中は 0〜2π に収まる", () => {
    const span = { start: 999000, end: 1500 }; // 長さ 1,000,000 の環
    expect(wrapsOrigin(span)).toBe(true);
    expect(spanLength(span, 1_000_000)).toBe(1001 + 1500);
    const arc = spanArc(span, 1_000_000);
    expect(arc.start).toBeCloseTo((998999 / 1e6) * TAU, 12);
    expect(arc.end).toBeGreaterThan(TAU);
    expect(arc.end).toBeCloseTo(TAU + (1500 / 1e6) * TAU, 12);
    // 真ん中は (998999 + 1001500) / 2 = 1000249.5 → 249.5 bp の位置
    expect(arc.mid).toBeCloseTo((249.5 / 1e6) * TAU, 12);
  });

  it("環全体の弧は 2π", () => {
    const arc = spanArc({ start: 1, end: 1000 }, 1000);
    expect(arc.end - arc.start).toBeCloseTo(TAU, 12);
  });
});

describe("arcLengthPx", () => {
  it("DESIGN.md 4.6.1: 半径300pxで 1 kbp は約0.4px", () => {
    expect(arcLengthPx(1000, MG, 300)).toBeCloseTo(0.406, 3);
  });
});

describe("linearSegments", () => {
  it("またがなければ1つ、またげば2つに分ける", () => {
    expect(linearSegments({ start: 5, end: 9 }, 100)).toEqual([{ start: 5, end: 9 }]);
    expect(linearSegments({ start: 95, end: 3 }, 100)).toEqual([
      { start: 95, end: 100 },
      { start: 1, end: 3 },
    ]);
  });
});
