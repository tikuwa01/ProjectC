import { describe, expect, it } from "vitest";
import { angleToPoint } from "../model/geometry";
import type { DrawnMark } from "./drawGenes";
import { markAt } from "./hitTest";
import { boxHitsBand, boxHitsObstacle, groupTicks, layoutLabelAngles, type Obstacle, resolveLabels } from "./labels";
import { annularSectorOutline, arrowSectorOutline, circleOutline, clipRect } from "./screenGeometry";
import { ringOnScreen, visibleAngleRange } from "./semantic";
import { CircleTrack, PathTrack } from "./track";

const TAU = Math.PI * 2;
const rect = clipRect(1280, 800);

describe("CircleTrack は今までの式と同じ値を返す", () => {
  const t = new CircleTrack(412.5, -37.25, 173.4);
  const angles = Array.from({ length: 97 }, (_, i) => (i / 96) * TAU * 1.03 - 0.1);
  const heights = [0, 12.3, 173.4, 173.4 - 12, 173.4 + 28, 173.4 + 60, 5_000.5];

  it("点(drawGenes の polar・geometry.angleToPoint と完全に同じ)", () => {
    for (const a of angles)
      for (const h of heights) {
        const polar = { x: t.cx + h * Math.sin(a), y: t.cy - h * Math.cos(a) };
        expect(t.point(a, h)).toEqual(polar);
        expect(t.point(a, h)).toEqual(angleToPoint(t.cx, t.cy, h, a));
        expect(t.pointX(a, h)).toBe(polar.x);
        expect(t.pointY(a, h)).toBe(polar.y);
        expect(t.normalAngle(a)).toBe(a);
      }
  });

  it("帯・矢印・輪郭・見える範囲・障害物は、包んだ関数の結果そのもの", () => {
    expect(t.sector(160, 172, 0.3, 0.9, rect)).toEqual(annularSectorOutline(t.cx, t.cy, 160, 172, 0.3, 0.9, rect));
    expect(t.arrowSector(160, 172, 0.3, 0.9, 0.05, -1, rect)).toEqual(
      arrowSectorOutline(t.cx, t.cy, 160, 172, 0.3, 0.9, 0.05, -1, rect),
    );
    expect(t.outline(rect)).toEqual(circleOutline(t.cx, t.cy, t.r, rect));
    const vp = { width: 390, height: 844 };
    expect(t.onScreen(vp)).toBe(ringOnScreen({ x: t.cx, y: t.cy }, t.r, vp));
    const far = new CircleTrack(195, 300_000, 299_600);
    expect(far.visibleRange(vp, 300)).toEqual(visibleAngleRange({ x: 195, y: 300_000 }, 299_600, vp, 300));
    expect(far.visibleRange(vp, 300)).not.toBeNull();
    expect(t.obstacle(161.4, 185.4)).toEqual({ kind: "ring", cx: t.cx, cy: t.cy, r0: 161.4, r1: 185.4 });
  });

  it("当たり判定の距離は、トラックのない印(今までの式)と同じ", () => {
    const base = { geneId: "g", repliconId: "c", center: { x: t.cx, y: t.cy }, r0: 173.4, r1: 181.4, a0: 1, a1: 1.1 };
    const withTrack: DrawnMark = { ...base, clickable: true, track: t };
    const without: DrawnMark = { ...base, clickable: true };
    for (const a of angles)
      for (const h of [150, 175, 190]) {
        const p = t.point(a, h);
        expect(markAt([withTrack], p, 1e9)).toBe(withTrack);
        expect(t.markDistance(p, base.r0, base.r1, base.a0, base.a1)).toBe(
          new CircleTrack(t.cx, t.cy, 0).markDistance(p, base.r0, base.r1, base.a0, base.a1),
        );
        expect(markAt([without], p, 1e9)).toBe(without);
      }
  });
});

/** 円を細かい点の列にしたもの(原点 = 真上、時計回り) */
function circlePoints(cx: number, cy: number, r: number, n: number) {
  return Array.from({ length: n }, (_, i) => angleToPoint(cx, cy, r, (i / n) * TAU));
}

describe("PathTrack: 細かい点の円は CircleTrack とほぼ同じ", () => {
  const c = new CircleTrack(100, 50, 200);
  const p = new PathTrack(circlePoints(100, 50, 200, 4096));

  it("基準の高さ・点・法線・最近点", () => {
    expect(p.r).toBeCloseTo(200, 1);
    for (let i = 0; i < 50; i++) {
      const a = (i / 50) * TAU + 0.01;
      for (const h of [p.r - 12, p.r, p.r + 28]) {
        const q = p.point(a, h);
        const e = c.point(a, h - p.r + c.r);
        expect(Math.hypot(q.x - e.x, q.y - e.y)).toBeLessThan(0.05);
        expect(p.pointX(a, h)).toBe(q.x);
        expect(p.pointY(a, h)).toBe(q.y);
      }
      expect(Math.abs(p.normalAngle(a) - a)).toBeLessThan(2e-3);
      const n = p.nearest(c.point(a, 230));
      expect(n.a).toBeCloseTo(a, 3);
      expect(n.h - p.r).toBeCloseTo(30, 1);
    }
  });
});

/**
 * 長円(スタジアム形): 直線の長さ 2L、両端は半径 R の半円。原点は上の辺の真ん中、時計回り。
 * 周の長さで等間隔に n 点
 */
function stadium(cx: number, cy: number, L: number, R: number, n: number) {
  const per = 4 * L + TAU * R;
  const at = (s: number) => {
    s = ((s % per) + per) % per;
    if (s < L) return { x: cx + s, y: cy - R };
    s -= L;
    if (s < Math.PI * R) return angleToPoint(cx + L, cy, R, s / R);
    s -= Math.PI * R;
    if (s < 2 * L) return { x: cx + L - s, y: cy + R };
    s -= 2 * L;
    if (s < Math.PI * R) return angleToPoint(cx - L, cy, R, Math.PI + s / R);
    s -= Math.PI * R;
    return { x: cx - L + s, y: cy - R };
  };
  return { points: Array.from({ length: n }, (_, i) => at((i / n) * per)), per };
}

describe("PathTrack: 長円", () => {
  const L = 300;
  const R = 100;
  const { points, per } = stadium(640, 400, L, R, 720);
  const t = new PathTrack(points);
  const aAt = (s: number) => (s / per) * TAU;

  it("基準の高さ・位置・法線・最近点・囲む箱", () => {
    expect(t.r).toBeCloseTo(per / TAU, 0);
    // 原点は上の辺の真ん中。上の辺の上では法線は真上、外へ 10 ずらすと 10 上
    expect(t.point(0, t.r)).toEqual({ x: 640, y: 300 });
    // 周の長さは折れ線の分だけ本当の長円より少し短いので、位置の比べは 0.01 px まで
    const top = t.point(aAt(L / 2), t.r + 10);
    expect(top.x).toBeCloseTo(640 + L / 2, 1);
    expect(top.y).toBeCloseTo(290, 6);
    expect(t.normalAngle(aAt(L / 2))).toBeCloseTo(0, 6);
    // 右の半円の真ん中(周の L + πR/2)は真右を向く。下の辺は真下
    expect(t.normalAngle(aAt(L + (Math.PI * R) / 2))).toBeCloseTo(Math.PI / 2, 2);
    expect(t.normalAngle(aAt(L + Math.PI * R + L))).toBeCloseTo(Math.PI, 6);
    // 内側の点は高さが r より小さい
    const n = t.nearest({ x: 500, y: 380 });
    expect(n.h - t.r).toBeCloseTo(-80, 6);
    expect(n.a).toBeCloseTo(aAt(4 * L + Math.PI * 2 * R - 140), 4);
    const b = t.bounds();
    expect(b.x).toBeCloseTo(640 - L - R, 0);
    expect(b.width).toBeCloseTo(2 * (L + R), 0);
    expect(b.height).toBeCloseTo(2 * R, 6);
    expect(t.anchor.x).toBeCloseTo(640, 6);
    expect(t.anchor.y).toBeCloseTo(400, 6);
  });

  it("帯の輪郭は高さ h0〜h1 の内側に入り、矢じりの先は帯の真ん中", () => {
    const a0 = aAt(L * 0.2);
    const a1 = aAt(L * 0.8);
    const s = t.sector(t.r, t.r + 12, a0, a1);
    for (const q of s) {
      const n = t.nearest(q);
      expect(n.h).toBeGreaterThanOrEqual(t.r - 1e-6);
      expect(n.h).toBeLessThanOrEqual(t.r + 12 + 1e-6);
    }
    const arrow = t.arrowSector(t.r, t.r + 12, a0, a1, 0.01, 1);
    expect(arrow).toContainEqual(t.point(a1, t.r + 6));
  });

  it("見える範囲: 小さい・画面に入るときは全周、大きく寄ると見える所だけ", () => {
    expect(t.visibleRange({ width: 1280, height: 800 }, 0)).toBeNull();
    // 4000 倍に広げた長円の、上の辺の真ん中あたりだけが画面に入る
    const big = new PathTrack(stadium(640, 400 + 4000 * R, 4000 * L, 4000 * R, 720).points);
    const range = big.visibleRange({ width: 1280, height: 800 }, 0);
    expect(range).not.toBeNull();
    const { from, to } = range!;
    // 原点(上の辺の真ん中)をまたぐ狭い範囲
    expect(from).toBeGreaterThan(Math.PI);
    expect(to).toBeLessThan(0.1);
    expect(big.onScreen({ width: 1280, height: 800 })).toBe(true);
    expect(t.onScreen({ width: 100, height: 100 })).toBe(false);
  });

  it("障害物: 帯の上の箱は当たり、内側・外側の箱は当たらない(内側を含む帯は内側も当たる)", () => {
    const band = t.obstacle(t.r - 12, t.r + 12);
    expect(band.kind).toBe("band");
    const box = (x: number, y: number) => ({ x: x - 5, y: y - 5, width: 10, height: 10 });
    expect(boxHitsObstacle(box(640, 300), band)).toBe(true);
    expect(boxHitsObstacle(box(640, 400), band)).toBe(false);
    expect(boxHitsObstacle(box(640, 250), band)).toBe(false);
    const disk = t.obstacle(0, t.r + 12);
    expect(boxHitsObstacle(box(640, 400), disk)).toBe(true);
    // 帯の縁を横切らない、帯の中の小さい箱
    if (band.kind !== "band") throw new Error("band");
    expect(boxHitsBand({ x: 639, y: 299, width: 2, height: 2 }, band)).toBe(true);
  });

  it("ラベルの配置(groupTicks・layoutLabelAngles・resolveLabels)と当たり判定(markAt)を通す", () => {
    // 上の辺に詰まった目盛り12個と、右の半円の目盛り3個
    const ticks = [
      ...Array.from({ length: 12 }, (_, i) => ({ item: i, symbol: `top${i}`, angle: aAt(L * 0.3 + i * 3) })),
      ...Array.from({ length: 3 }, (_, i) => ({ item: 12 + i, symbol: `cap${i}`, angle: aAt(L + 40 + i * 60) })),
    ];
    // 1ラジアンあたりの px は t.r(円の半径と同じ使い方)
    const groups = groupTicks(ticks, t.r);
    expect(groups.length).toBeGreaterThan(3);
    expect(groups.length).toBeLessThan(ticks.length);
    const off = 28;
    const R2 = t.r + off;
    const boxes = groups.map((g) => ({ width: g.text.length * 7 + 6, height: 16 }));
    const angles = layoutLabelAngles(
      groups.map((g) => g.angle),
      boxes,
      R2,
      (a) => t.normalAngle(a),
    );
    // 並び順を保つ
    const order = [...angles.keys()].sort((i, j) => groups[i]!.angle - groups[j]!.angle);
    for (let k = 1; k < order.length; k++) expect(angles[order[k]!]!).toBeGreaterThan(angles[order[k - 1]!]!);
    // 環の帯(目盛りの帯の太さ)を障害物にして、外へ離しながら置く
    const obstacles: Obstacle[] = [t.obstacle(t.r - 12, t.r + 12)];
    const placed = resolveLabels(
      groups.map((g, i) => {
        const a = angles[i]!;
        const right = Math.sin(t.normalAngle(a)) >= 0;
        return {
          priority: 2,
          order: i,
          must: false,
          elbow: t.point(g.angle, t.r + 14),
          options: [0, 12, 24, 36, 48, 60].map((d, tier) => {
            const anchor = t.point(a, R2 + d);
            const w = boxes[i]!.width;
            return {
              box: { x: right ? anchor.x : anchor.x - w, y: anchor.y - 8, width: w, height: 16 },
              value: g.text,
              anchor,
              tier,
            };
          }),
        };
      }),
      obstacles,
      { width: 1280, height: 800 },
    );
    const shown = placed.filter((p) => p !== null);
    expect(shown.length).toBeGreaterThan(3);
    for (const p of shown) expect(boxHitsObstacle(p!.box, obstacles[0]!)).toBe(false);

    // 当たり判定: 目盛りの帯(+鎖は外側 8px)の上・近く・遠く
    const marks: DrawnMark[] = ticks.map((tk) => ({
      geneId: `g${tk.item}`,
      repliconId: "c",
      center: t.anchor,
      r0: t.r,
      r1: t.r + 8,
      a0: tk.angle - 0.001,
      a1: tk.angle + 0.001,
      clickable: true,
      track: t,
    }));
    const tick5 = ticks[5]!.angle;
    expect(markAt(marks, t.point(tick5, t.r + 4), 3)?.geneId).toBe("g5");
    expect(markAt(marks, t.point(tick5, t.r + 10), 3)?.geneId).toBe("g5");
    expect(markAt(marks, t.point(tick5, t.r + 20), 3)).toBeUndefined();
    expect(markAt(marks, t.point(ticks[13]!.angle, t.r - 2), 3)?.geneId).toBe("g13");
    expect(markAt(marks, t.anchor, 10)).toBeUndefined();
  });
});
