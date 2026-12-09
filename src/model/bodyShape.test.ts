import { describe, expect, it } from "vitest";
import {
  closedLength,
  distanceToClosed,
  fitCenterline,
  lineHead,
  lineLength,
  loopAround,
  minRadius,
  pointAlong,
  resampleClosed,
  SHAPE_PARAMS,
  startAtOrigin,
  tubeOutline,
  unitCenterline,
} from "./bodyShape";

const BOX = { x: 0, y: 0, width: 300, height: 180 };

/** 点の列の符号つき面積(画面の向き(y が下)で時計回りなら正) */
function signedArea(pts: readonly { x: number; y: number }[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!;
    const q = pts[(i + 1) % pts.length]!;
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
}

describe("中心線(unitCenterline)", () => {
  it("弧菌の既定(V-A): 長さ = aspect − 1、曲がり 85°、両端が上がる", () => {
    const line = unitCenterline("vibrio");
    expect(lineLength(line)).toBeCloseTo(SHAPE_PARAMS.vibrio!.aspect!.def - 1, 3);
    const first = line[0]!;
    const mid = line[Math.floor(line.length / 2)]!;
    expect(first.y).toBeLessThan(mid.y); // y が下向き: 端が上
    const a0 = Math.atan2(line[1]!.y - first.y, line[1]!.x - first.x);
    const n = line.length;
    const a1 = Math.atan2(line[n - 1]!.y - line[n - 2]!.y, line[n - 1]!.x - line[n - 2]!.x);
    // 端の区間の向き(弦)どうしなので、区間1つ分(85° ÷ 96)少ない
    expect(((a0 - a1) * 180) / Math.PI).toBeCloseTo((85 * (n - 2)) / (n - 1), 6);
  });
  it("らせん菌の既定(S-A): 横の長さ aspect − 1、波 2、高さ 1.1", () => {
    const line = unitCenterline("spiral");
    expect(line.at(-1)!.x - line[0]!.x).toBeCloseTo(8, 9);
    expect(Math.max(...line.map((p) => p.y))).toBeCloseTo(1.1, 2);
    // 符号の変わる回数 = 2 × 波 − 1(両端は 0)
    let flips = 0;
    for (let i = 2; i < line.length - 1; i++) if (Math.sign(line[i]!.y) !== Math.sign(line[i - 1]!.y)) flips++;
    expect(flips).toBe(3);
  });
  it("rod はまっすぐな中心線(長さ = 300/180 − 1。案4b の試し用。Q-37)、coccus は中心線を持たない", () => {
    const line = unitCenterline("rod");
    expect(line.every((p) => p.y === 0)).toBe(true);
    expect(line.at(-1)!.x - line[0]!.x).toBeCloseTo(300 / 180 - 1, 9);
    const { thickness } = fitCenterline(line, BOX);
    expect(thickness).toBeCloseTo(180, 6);
    expect(() => unitCenterline("coccus")).toThrow();
  });
});

describe("箱に収める(fitCenterline)と管の輪郭", () => {
  it("体の太さの分も含めて 300×180 の箱にちょうど収まる", () => {
    for (const shape of ["vibrio", "spiral"] as const) {
      const { line, thickness } = fitCenterline(unitCenterline(shape), BOX);
      const out = tubeOutline(line, thickness);
      const xs = out.map((p) => p.x);
      const ys = out.map((p) => p.y);
      expect(Math.min(...xs)).toBeGreaterThanOrEqual(-1e-6);
      expect(Math.max(...xs)).toBeLessThanOrEqual(300 + 1e-6);
      expect(Math.min(...ys)).toBeGreaterThanOrEqual(-1e-6);
      expect(Math.max(...ys)).toBeLessThanOrEqual(180 + 1e-6);
      // どちらかの辺にはちょうど届く
      const fill = Math.max((Math.max(...xs) - Math.min(...xs)) / 300, (Math.max(...ys) - Math.min(...ys)) / 180);
      expect(fill).toBeGreaterThan(0.98);
    }
  });
  it("輪郭は中心線から太さの半分の所にある", () => {
    const { line, thickness } = fitCenterline(unitCenterline("vibrio"), BOX);
    const out = tubeOutline(line, thickness);
    // 中心線の真ん中の点から輪郭までの最短の距離は、太さの半分
    expect(distanceToClosed(line[48]!, out)).toBeCloseTo(thickness / 2, 1);
  });
});

describe("閉曲線(loopAround)・作り直し・原点", () => {
  const { line, thickness } = fitCenterline(unitCenterline("vibrio"), BOX);
  const d = thickness * 0.36;
  const loop = startAtOrigin(resampleClosed(loopAround(line, d), 1440));

  it("時計回り(画面の向き)", () => {
    expect(signedArea(loop)).toBeGreaterThan(0);
  });
  it("1440 点、周の長さで等間隔", () => {
    expect(loop.length).toBeGreaterThanOrEqual(1440);
    const per = closedLength(loop);
    const steps = loop.map((p, i) =>
      Math.hypot(loop[(i + 1) % loop.length]!.x - p.x, loop[(i + 1) % loop.length]!.y - p.y),
    );
    // 原点を足した1区間以外は、ほぼ per / 1440
    const ok = steps.filter((s) => Math.abs(s - per / 1440) < (per / 1440) * 0.05).length;
    expect(ok).toBeGreaterThanOrEqual(1438);
  });
  it("原点は囲む箱の中心の縦の線と、上側の交わる所", () => {
    const xs = loop.map((p) => p.x);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    expect(loop[0]!.x).toBeCloseTo(cx, 9);
    // 同じ縦の線と交わる点のうち、いちばん上
    const near = loop.filter((p) => Math.abs(p.x - cx) < 1);
    expect(Math.min(...near.map((p) => p.y))).toBeGreaterThanOrEqual(loop[0]!.y - 0.5);
    // 弧菌では内側(くぼみ側)の線の真ん中: 中心線の真ん中のすぐ上
    const mid = line[48]!;
    expect(loop[0]!.y).toBeCloseTo(mid.y - d, 0);
    // 次の点は右(時計回り)
    expect(loop[1]!.x).toBeGreaterThan(loop[0]!.x);
  });
  it("閉曲線の線はどこでも中心線から d 以上離れる(内側の線がつぶれない)", () => {
    for (let i = 0; i < loop.length; i += 7) {
      let best = Infinity;
      for (let j = 1; j < line.length; j++) {
        const a = line[j - 1]!;
        const b = line[j]!;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const t = Math.max(0, Math.min(1, ((loop[i]!.x - a.x) * dx + (loop[i]!.y - a.y) * dy) / (dx * dx + dy * dy)));
        best = Math.min(best, Math.hypot(loop[i]!.x - a.x - dx * t, loop[i]!.y - a.y - dy * t));
      }
      expect(best).toBeGreaterThan(d * 0.99);
    }
  });
  it("円では、原点の決まりが真上になる", () => {
    const circle = Array.from({ length: 360 }, (_, i) => {
      const a = (i / 360) * Math.PI * 2 + 0.3;
      return { x: Math.cos(a), y: Math.sin(a) };
    });
    const o = startAtOrigin(circle);
    expect(o[0]!.x).toBeCloseTo(0, 9);
    expect(o[0]!.y).toBeCloseTo(-1, 3);
  });
});

describe("線の部品", () => {
  it("lineHead・pointAlong・minRadius", () => {
    const line = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 20, y: 0 },
    ];
    expect(lineHead(line, 15).at(-1)).toEqual({ x: 15, y: 0 });
    expect(pointAlong(line, 5)).toEqual({ x: 5, y: 0 });
    expect(minRadius(line)).toBe(Infinity);
    const arc = Array.from({ length: 50 }, (_, i) => ({ x: 7 * Math.cos(i / 20), y: 7 * Math.sin(i / 20) }));
    expect(minRadius(arc)).toBeCloseTo(7, 6);
  });
});
