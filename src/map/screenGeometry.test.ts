import { describe, expect, it } from "vitest";
import type { Point } from "./camera";
import {
  annularSectorOutline,
  arrowSectorOutline,
  capsuleOutline,
  circleOutline,
  CLIP_MARGIN_PX,
  clipClosedPolyline,
  clipPolygon,
  clipRect,
  MAX_ERROR_PX,
} from "./screenGeometry";

const W = 1280;
const H = 720;
const rect = clipRect(W, H);
const inRect = (p: Point) =>
  p.x >= rect.minX - 1e-6 && p.x <= rect.maxX + 1e-6 && p.y >= rect.minY - 1e-6 && p.y <= rect.maxY + 1e-6;

/** 1万倍・3万倍のときの環: 半径数十万〜数百万px、中心は画面から遠く離れている。環の上端が画面の (640, 300) */
function hugeRing(r: number) {
  return { cx: 640, cy: 300 + r, r };
}

describe("大きな円(1万倍・3万倍)", () => {
  for (const r of [757_000, 2_271_396]) {
    it(`半径 ${r}px: 線は画面と余白の中だけ、本当の円からのずれは ${MAX_ERROR_PX}px 以下`, () => {
      const { cx, cy } = hugeRing(r);
      const outline = circleOutline(cx, cy, r, rect);
      const runs = clipClosedPolyline(outline, rect);
      expect(runs.length).toBe(1);
      const pts = runs.flat();
      expect(pts.every(inRect)).toBe(true);
      // 画面を横切る(左端から右端まで)
      expect(Math.min(...pts.map((p) => p.x))).toBeCloseTo(rect.minX, 3);
      expect(Math.max(...pts.map((p) => p.x))).toBeCloseTo(rect.maxX, 3);
      // 折れ線の各辺の真ん中が、本当の円から MAX_ERROR_PX 以内
      const run = runs[0]!;
      for (let i = 0; i + 1 < run.length; i++) {
        const m = { x: (run[i]!.x + run[i + 1]!.x) / 2, y: (run[i]!.y + run[i + 1]!.y) / 2 };
        expect(Math.abs(Math.hypot(m.x - cx, m.y - cy) - r)).toBeLessThanOrEqual(MAX_ERROR_PX + 1e-6);
      }
      // 点の数は少ない(描画が重くならない)
      expect(outline.length).toBeLessThan(5000);
    });
  }

  it("塗り: 切り抜いた多角形は余白の中に収まり、円の内側の部分(画面の下側)を覆う", () => {
    const { cx, cy, r } = hugeRing(2_271_396);
    const poly = clipPolygon(circleOutline(cx, cy, r, rect), rect);
    expect(poly.length).toBeGreaterThanOrEqual(3);
    expect(poly.every(inRect)).toBe(true);
    // 環の上端は y = 300。下側の角は円の内側なので、多角形に含まれる
    expect(poly.some((p) => p.y === rect.maxY && p.x === rect.minX)).toBe(true);
    expect(Math.min(...poly.map((p) => p.y))).toBeGreaterThan(299);
  });

  it("画面が円の内側に完全に入るとき: 塗りは画面全体、線はなし", () => {
    const r = 2_000_000;
    const outline = circleOutline(W / 2, H / 2, r, rect);
    const poly = clipPolygon(outline, rect);
    const xs = poly.map((p) => p.x);
    const ys = poly.map((p) => p.y);
    expect([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]).toEqual([
      rect.minX,
      rect.maxX,
      rect.minY,
      rect.maxY,
    ]);
    expect(clipClosedPolyline(outline, rect)).toEqual([]);
  });

  it("画面が円の外側にあるとき: 何も描かない", () => {
    // 円の外側だが、円を囲む箱の中にある(画面の角から円の縁まで約3万px)
    const r = 2_000_000;
    const outline = circleOutline(W / 2 + r * 0.72, H / 2 + r * 0.72, r, rect);
    expect(clipPolygon(outline, rect)).toEqual([]);
    expect(clipClosedPolyline(outline, rect)).toEqual([]);
    // 箱の外: そもそも点を作らない
    expect(circleOutline(-1e7, -1e7, 100, rect)).toEqual([]);
  });
});

describe("小さな円とカプセル形", () => {
  it("画面に収まる円は、全体が1本の閉じた線になる", () => {
    const outline = circleOutline(200, 200, 60, rect);
    const runs = clipClosedPolyline(outline, rect);
    expect(runs).toHaveLength(1);
    for (const p of outline) expect(Math.abs(Math.hypot(p.x - 200, p.y - 200) - 60)).toBeLessThan(1e-9);
  });

  it("カプセル形: 輪郭の点は、まっすぐな辺か丸い端の上にある", () => {
    const [x, y, w, h] = [100, 100, 300, 180];
    const r = h / 2;
    for (const p of capsuleOutline(x, y, w, h, rect)) {
      const nx = Math.min(Math.max(p.x, x + r), x + w - r);
      expect(Math.abs(Math.hypot(p.x - nx, p.y - (y + r)) - r)).toBeLessThan(1e-9);
    }
  });

  it("3万倍のカプセル形(体)でも、塗りの点は余白の中に収まる", () => {
    const k = 34_000;
    const outline = capsuleOutline(-200 * k, -60 * k, 300 * k, 180 * k, rect);
    const poly = clipPolygon(outline, rect);
    expect(poly.length).toBeGreaterThanOrEqual(3);
    expect(poly.every(inRect)).toBe(true);
    expect(CLIP_MARGIN_PX).toBeGreaterThan(0);
  });
});

describe("扇形の帯(遺伝子の目盛りが2pxより太いとき)", () => {
  /** 上が0・時計回りの角度 */
  const clock = (cx: number, cy: number, p: Point) => {
    const a = Math.atan2(p.x - cx, -(p.y - cy));
    return a < 0 ? a + 2 * Math.PI : a;
  };

  it("小さな環: 輪郭の点は内側と外側の円の上にあり、角度の範囲に入る", () => {
    const [cx, cy, r0, r1, a0, a1] = [640, 360, 200, 208, 0.3, 0.6];
    const pts = annularSectorOutline(cx, cy, r0, r1, a0, a1, rect);
    expect(pts.length).toBeGreaterThan(4);
    for (const p of pts) {
      const d = Math.hypot(p.x - cx, p.y - cy);
      expect(Math.min(Math.abs(d - r0), Math.abs(d - r1))).toBeLessThan(1e-6);
      const a = clock(cx, cy, p);
      expect(a).toBeGreaterThanOrEqual(a0 - 1e-9);
      expect(a).toBeLessThanOrEqual(a1 + 1e-9);
    }
    // 外側の弧の両端が、角度 a0・a1 にある
    expect(clock(cx, cy, pts[0]!)).toBeCloseTo(a0, 9);
    expect(Math.hypot(pts[0]!.x - cx, pts[0]!.y - cy)).toBeCloseTo(r1, 9);
  });

  it("角度0(真上)をまたぐ帯(-0.1〜0.1)も、上の方に描かれる", () => {
    const [cx, cy] = [640, 360];
    const pts = annularSectorOutline(cx, cy, 100, 108, -0.1, 0.1, rect);
    for (const p of pts) expect(p.y).toBeLessThan(cy - 90);
  });

  it("大きく拡大した環: 画面の近くに収まり、帯の幅は8px", () => {
    const { cx, cy, r } = hugeRing(3_000_000);
    // 画面の真上(角度0)の近くに、幅 200px ほどの帯
    const half = 100 / r;
    const pts = annularSectorOutline(cx, cy, r - 8, r, -half, half, rect);
    expect(pts.length).toBeGreaterThan(3);
    for (const p of pts) {
      expect(p.x).toBeGreaterThan(rect.minX - 300);
      expect(p.x).toBeLessThan(rect.maxX + 300);
      expect(p.y).toBeGreaterThan(290 - 1);
      expect(p.y).toBeLessThan(300 + 8 + 1);
    }
  });

  it("画面から遠い環では、何も返さない", () => {
    expect(annularSectorOutline(-5000, -5000, 100, 108, 0, 1, rect)).toEqual([]);
  });
});

describe("鎖の向きの矢印(L2)", () => {
  const clock = (cx: number, cy: number, p: Point) => {
    const a = Math.atan2(p.x - cx, -(p.y - cy));
    return a < 0 ? a + 2 * Math.PI : a;
  };

  for (const dir of [1, -1] as const) {
    it(`矢じりの先は帯の真ん中の太さで、${dir === 1 ? "時計回り(+鎖)" : "反時計回り(−鎖)"}の端にある`, () => {
      const [cx, cy, r0, r1, a0, a1, head] = [640, 360, 200, 212, 0.3, 0.6, 0.06];
      const pts = arrowSectorOutline(cx, cy, r0, r1, a0, a1, head, dir, rect);
      // 先(角度がいちばん端の点)は1つだけで、半径は真ん中
      const tipAngle = dir === 1 ? a1 : a0;
      const tips = pts.filter((p) => Math.abs(clock(cx, cy, p) - tipAngle) < 1e-9);
      expect(tips).toHaveLength(1);
      expect(Math.hypot(tips[0]!.x - cx, tips[0]!.y - cy)).toBeCloseTo((r0 + r1) / 2, 9);
      // 反対の端は、内側と外側の2点(平らな端)
      const tail = dir === 1 ? a0 : a1;
      expect(pts.filter((p) => Math.abs(clock(cx, cy, p) - tail) < 1e-9)).toHaveLength(2);
      for (const p of pts) {
        const a = clock(cx, cy, p);
        expect(a).toBeGreaterThanOrEqual(a0 - 1e-9);
        expect(a).toBeLessThanOrEqual(a1 + 1e-9);
      }
    });
  }

  it("矢じりは弧より長くならない(短い遺伝子)", () => {
    const pts = arrowSectorOutline(640, 360, 200, 212, 0.3, 0.31, 1, 1, rect);
    for (const p of pts) expect(Math.atan2(p.x - 640, -(p.y - 360))).toBeGreaterThanOrEqual(0.3 - 1e-9);
    expect(pts.length).toBeGreaterThan(4);
  });

  it("3万倍の環でも画面の近くに収まる", () => {
    const { cx, cy, r } = hugeRing(3_000_000);
    const half = 100 / r;
    const pts = arrowSectorOutline(cx, cy, r - 12, r, -half, half, 12 / r, -1, rect);
    expect(pts.length).toBeGreaterThan(3);
    for (const p of pts) {
      expect(p.x).toBeGreaterThan(rect.minX - 300);
      expect(p.x).toBeLessThan(rect.maxX + 300);
      expect(p.y).toBeGreaterThan(299);
      expect(p.y).toBeLessThan(313);
    }
  });
});
