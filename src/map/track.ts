// 環のトラック(体の形の型 段階 (1)。docs/DESIGN.md 2.6・docs/BODY_SHAPES_PLAN.md 8章)。
// 環を「閉じた線 + 周の上の位置」として扱う。描画・ラベル・当たり判定・ズームは、中心と半径を直接使わずにここを通す。
// - 周の上の位置 a は今までの角度(0 = 真上、時計回り、0〜2π)。円でない閉曲線では「周の割合 × 2π」。
// - 高さ h は半径の数え方のまま。円では半径そのもの、閉曲線では「線から外へのずれ + r」。
// - r は基準の高さ(円は半径、閉曲線は周の長さ ÷ 2π = 1ラジアンあたりの長さ)。
// CircleTrack は今までの式をそのまま呼ぶ(円の株の座標・見た目は変わらない)。PathTrack は段階 (2) から使う。

import type { Box, RingLayout } from "../model/layout";
import type { Camera, Point, Viewport } from "./camera";
import { worldToScreen } from "./camera";
import { type Obstacle, segmentHitsBox } from "./labels";
import { annularSectorOutline, arcRuns, arrowSectorOutline, circleOutline, type Rect } from "./screenGeometry";
import { angleOf, normAngle, ringOnScreen, visibleAngleRange } from "./semantic";

const TAU = Math.PI * 2;

export interface AngleRange {
  from: number;
  to: number;
}

export interface Track {
  readonly kind: "circle" | "path";
  /** 基準の高さ(円は半径。閉曲線は周の長さ ÷ 2π)。弧の長さ = 角度 × r */
  readonly r: number;
  /** 名前などを置く中心(円は中心。閉曲線は囲む箱の中心) */
  readonly anchor: Point;
  /** 位置 a・高さ h の点 */
  point(a: number, h: number): Point;
  /** point の x だけ(新しいオブジェクトを作らない。目盛りなど数の多い所で使う) */
  pointX(a: number, h: number): number;
  /** point の y だけ */
  pointY(a: number, h: number): number;
  /** 位置 a での外向きの法線の向き(角度と同じ数え方。円は a そのもの) */
  normalAngle(a: number): number;
  /** 点に一番近い線の上の位置と、その点の高さ */
  nearest(p: Point): { a: number; h: number };
  /** 点の位置(当たり判定の並べ替え用。円は今までの atan2 のまま、正規化しない) */
  angleAt(p: Point): number;
  /** 環の線(高さ r)の閉じた輪郭 */
  outline(rect: Rect): Point[];
  /** 環の線(高さ r)の a0〜a1(a1 > a0)の部分 */
  runs(a0: number, a1: number, rect: Rect): Point[][];
  /** 高さ h0〜h1、位置 a0〜a1 の帯の輪郭 */
  sector(h0: number, h1: number, a0: number, a1: number, rect: Rect): Point[];
  /** 帯の先を矢じりにした輪郭(screenGeometry.arrowSectorOutline と同じ決まり) */
  arrowSector(h0: number, h1: number, a0: number, a1: number, head: number, dir: 1 | -1, rect: Rect): Point[];
  /** 点から帯(h0〜h1、a0〜a1)までの距離(px)。中なら 0 */
  markDistance(p: Point, h0: number, h1: number, a0: number, a1: number): number;
  /** 画面に入っている位置の範囲(全周なら null)。semantic.visibleAngleRange と同じ決まり */
  visibleRange(viewport: Viewport, margin: number): AngleRange | null;
  /** 環の線が画面に一部でも入っているか */
  onScreen(viewport: Viewport): boolean;
  /** 環のまわり reach px までが画面にかかるか */
  near(viewport: Viewport, reach: number): boolean;
  /** ラベルがよける障害物(高さ h0〜h1 の帯。h0 ≤ 0 なら内側を全部含む) */
  obstacle(h0: number, h1: number): Obstacle;
  /** 環の線を囲む箱 */
  bounds(): Box;
}

/** 角度 a が [a0, a1] の外なら、近い方の端までの角度(中なら 0)。hitTest と同じ */
export function angleGap(a: number, a0: number, a1: number): number {
  const mid = (a0 + a1) / 2;
  const half = (a1 - a0) / 2;
  let d = (((a - mid) % TAU) + TAU) % TAU;
  if (d > Math.PI) d = TAU - d;
  return Math.max(0, d - half);
}

/** 円の環。今までの式(drawGenes の polar・screenGeometry・semantic・hitTest)をそのまま呼ぶ */
export class CircleTrack implements Track {
  readonly kind = "circle" as const;
  readonly anchor: Point;
  constructor(
    readonly cx: number,
    readonly cy: number,
    readonly r: number,
  ) {
    this.anchor = { x: cx, y: cy };
  }
  point(a: number, h: number): Point {
    return { x: this.cx + h * Math.sin(a), y: this.cy - h * Math.cos(a) };
  }
  pointX(a: number, h: number): number {
    return this.cx + h * Math.sin(a);
  }
  pointY(a: number, h: number): number {
    return this.cy - h * Math.cos(a);
  }
  normalAngle(a: number): number {
    return a;
  }
  nearest(p: Point): { a: number; h: number } {
    return { a: angleOf(this.anchor, p), h: Math.hypot(p.x - this.cx, p.y - this.cy) };
  }
  angleAt(p: Point): number {
    return Math.atan2(p.x - this.cx, -(p.y - this.cy));
  }
  outline(rect: Rect): Point[] {
    return circleOutline(this.cx, this.cy, this.r, rect);
  }
  runs(a0: number, a1: number, rect: Rect): Point[][] {
    return arcRuns(this.cx, this.cy, this.r, a0, a1, rect);
  }
  sector(h0: number, h1: number, a0: number, a1: number, rect: Rect): Point[] {
    return annularSectorOutline(this.cx, this.cy, h0, h1, a0, a1, rect);
  }
  arrowSector(h0: number, h1: number, a0: number, a1: number, head: number, dir: 1 | -1, rect: Rect): Point[] {
    return arrowSectorOutline(this.cx, this.cy, h0, h1, a0, a1, head, dir, rect);
  }
  markDistance(p: Point, h0: number, h1: number, a0: number, a1: number): number {
    const dx = p.x - this.cx;
    const dy = p.y - this.cy;
    const r = Math.hypot(dx, dy);
    const a = Math.atan2(dx, -dy);
    const radial = r < h0 ? h0 - r : r > h1 ? r - h1 : 0;
    const tangential = angleGap(a, a0, a1) * r;
    return Math.hypot(radial, tangential);
  }
  visibleRange(viewport: Viewport, margin: number): AngleRange | null {
    return visibleAngleRange(this.anchor, this.r, viewport, margin);
  }
  onScreen(viewport: Viewport): boolean {
    return ringOnScreen(this.anchor, this.r, viewport);
  }
  near(viewport: Viewport, reach: number): boolean {
    const d = this.r + reach;
    return this.cx + d >= 0 && this.cx - d <= viewport.width && this.cy + d >= 0 && this.cy - d <= viewport.height;
  }
  obstacle(h0: number, h1: number): Obstacle {
    return { kind: "ring", cx: this.cx, cy: this.cy, r0: h0, r1: h1 };
  }
  bounds(): Box {
    return { x: this.cx - this.r, y: this.cy - this.r, width: this.r * 2, height: this.r * 2 };
  }
}

/**
 * 閉じた点の列の環(原点 = 最初の点、画面の向き(y が下)で時計回り)。点の間は直線でつなぎ、
 * 法線は隣の辺の法線の平均を辺の上で補間する(高さを変えても角が尖らないように)
 */
export class PathTrack implements Track {
  readonly kind = "path" as const;
  readonly r: number;
  readonly anchor: Point;
  private readonly xs: Float64Array;
  private readonly ys: Float64Array;
  /** 点の法線(単位ベクトル) */
  private readonly nx: Float64Array;
  private readonly ny: Float64Array;
  /** 点までの周の長さ(最後に全周の長さを足して n + 1 個) */
  private readonly s: Float64Array;
  private readonly length: number;
  private readonly box: Box;
  // pointX・pointY の計算の置き場(新しいオブジェクトを作らない)
  private ex = 0;
  private ey = 0;

  constructor(points: readonly Point[]) {
    const n = points.length;
    if (n < 3) throw new Error("PathTrack: 点が3つ以上必要");
    this.xs = new Float64Array(n);
    this.ys = new Float64Array(n);
    this.s = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) {
      this.xs[i] = points[i]!.x;
      this.ys[i] = points[i]!.y;
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      this.s[i + 1] = this.s[i]! + Math.hypot(this.xs[j]! - this.xs[i]!, this.ys[j]! - this.ys[i]!);
    }
    this.length = this.s[n]!;
    this.r = this.length / TAU;
    // 辺の法線: 向き (dx, dy) に対して (dy, -dx)(時計回りの外向き)
    const segNx = new Float64Array(n);
    const segNy = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const len = this.s[i + 1]! - this.s[i]! || 1;
      segNx[i] = (this.ys[j]! - this.ys[i]!) / len;
      segNy[i] = -(this.xs[j]! - this.xs[i]!) / len;
    }
    this.nx = new Float64Array(n);
    this.ny = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const p = (i + n - 1) % n;
      const x = segNx[p]! + segNx[i]!;
      const y = segNy[p]! + segNy[i]!;
      const len = Math.hypot(x, y) || 1;
      this.nx[i] = x / len;
      this.ny[i] = y / len;
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < n; i++) {
      minX = Math.min(minX, this.xs[i]!);
      maxX = Math.max(maxX, this.xs[i]!);
      minY = Math.min(minY, this.ys[i]!);
      maxY = Math.max(maxY, this.ys[i]!);
    }
    this.box = { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
    this.anchor = { x: minX + this.box.width / 2, y: minY + this.box.height / 2 };
  }

  private get n(): number {
    return this.xs.length;
  }

  /** 位置 a の辺の番号と、辺の中の割合 */
  private locate(a: number): { i: number; t: number } {
    const target = (normAngle(a) / TAU) * this.length;
    let lo = 0;
    let hi = this.n - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.s[mid]! <= target) lo = mid;
      else hi = mid - 1;
    }
    const len = this.s[lo + 1]! - this.s[lo]!;
    return { i: lo, t: len > 0 ? (target - this.s[lo]!) / len : 0 };
  }

  /** 位置 a・高さ h の点を ex・ey に置く */
  private evaluate(a: number, h: number): void {
    const { i, t } = this.locate(a);
    const j = (i + 1) % this.n;
    const bx = this.xs[i]! + (this.xs[j]! - this.xs[i]!) * t;
    const by = this.ys[i]! + (this.ys[j]! - this.ys[i]!) * t;
    let nx = this.nx[i]! + (this.nx[j]! - this.nx[i]!) * t;
    let ny = this.ny[i]! + (this.ny[j]! - this.ny[i]!) * t;
    const len = Math.hypot(nx, ny) || 1;
    nx /= len;
    ny /= len;
    const off = h - this.r;
    this.ex = bx + off * nx;
    this.ey = by + off * ny;
  }

  point(a: number, h: number): Point {
    this.evaluate(a, h);
    return { x: this.ex, y: this.ey };
  }
  pointX(a: number, h: number): number {
    this.evaluate(a, h);
    return this.ex;
  }
  pointY(a: number, h: number): number {
    this.evaluate(a, h);
    return this.ey;
  }
  normalAngle(a: number): number {
    const { i, t } = this.locate(a);
    const j = (i + 1) % this.n;
    const nx = this.nx[i]! + (this.nx[j]! - this.nx[i]!) * t;
    const ny = this.ny[i]! + (this.ny[j]! - this.ny[i]!) * t;
    return normAngle(Math.atan2(nx, -ny));
  }
  nearest(p: Point): { a: number; h: number } {
    let best = Infinity;
    let bestS = 0;
    let bestSign = 1;
    for (let i = 0; i < this.n; i++) {
      const j = (i + 1) % this.n;
      const dx = this.xs[j]! - this.xs[i]!;
      const dy = this.ys[j]! - this.ys[i]!;
      const len2 = dx * dx + dy * dy;
      const t = len2 > 0 ? Math.min(1, Math.max(0, ((p.x - this.xs[i]!) * dx + (p.y - this.ys[i]!) * dy) / len2)) : 0;
      const qx = this.xs[i]! + dx * t;
      const qy = this.ys[i]! + dy * t;
      const d = Math.hypot(p.x - qx, p.y - qy);
      if (d < best) {
        best = d;
        bestS = this.s[i]! + (this.s[i + 1]! - this.s[i]!) * t;
        const nx = this.nx[i]! + (this.nx[j]! - this.nx[i]!) * t;
        const ny = this.ny[i]! + (this.ny[j]! - this.ny[i]!) * t;
        bestSign = (p.x - qx) * nx + (p.y - qy) * ny >= 0 ? 1 : -1;
      }
    }
    return { a: normAngle((bestS / this.length) * TAU), h: this.r + bestSign * best };
  }
  angleAt(p: Point): number {
    return this.nearest(p).a;
  }

  /** a0〜a1(a1 > a0。2π を超えてよい)の間の点の位置: 端と、間の頂点 */
  private params(a0: number, a1: number): number[] {
    const out = [a0];
    const base = Math.floor(a0 / TAU) * TAU;
    for (let k = 0; base + k * TAU < a1; k++) {
      for (let i = 0; i < this.n; i++) {
        const a = base + k * TAU + (this.s[i]! / this.length) * TAU;
        if (a > a0 && a < a1) out.push(a);
      }
    }
    out.push(a1);
    return out;
  }

  outline(): Point[] {
    return Array.from({ length: this.n }, (_, i) => ({ x: this.xs[i]!, y: this.ys[i]! }));
  }
  runs(a0: number, a1: number): Point[][] {
    return [this.params(a0, a1).map((a) => this.point(a, this.r))];
  }
  sector(h0: number, h1: number, a0: number, a1: number): Point[] {
    const ps = this.params(a0, a1);
    const outer = ps.map((a) => this.point(a, h1));
    const inner = ps.map((a) => this.point(a, h0)).reverse();
    return [...outer, ...inner];
  }
  arrowSector(h0: number, h1: number, a0: number, a1: number, head: number, dir: 1 | -1): Point[] {
    const h = Math.min(head, (a1 - a0) * 0.9);
    const b0 = dir === 1 ? a0 : a0 + h;
    const b1 = dir === 1 ? a1 - h : a1;
    const ps = this.params(b0, b1);
    const outer = ps.map((a) => this.point(a, h1));
    const inner = ps.map((a) => this.point(a, h0)).reverse();
    const tip = this.point(dir === 1 ? a1 : a0, (h0 + h1) / 2);
    return dir === 1 ? [...outer, tip, ...inner] : [...outer, ...inner, tip];
  }
  markDistance(p: Point, h0: number, h1: number, a0: number, a1: number): number {
    const { a, h } = this.nearest(p);
    const radial = h < h0 ? h0 - h : h > h1 ? h - h1 : 0;
    const tangential = angleGap(a, a0, a1) * this.r;
    return Math.hypot(radial, tangential);
  }
  visibleRange(viewport: Viewport, margin: number): AngleRange | null {
    const r = this.box;
    const inside =
      r.x >= -margin &&
      r.y >= -margin &&
      r.x + r.width <= viewport.width + margin &&
      r.y + r.height <= viewport.height + margin;
    // 円と同じく、環が小さい(画面の大きさの4倍未満)か画面に収まるときは全周
    if (inside || Math.max(r.width, r.height) < Math.max(viewport.width, viewport.height) * 4) return null;
    const view = {
      x: -margin,
      y: -margin,
      width: viewport.width + margin * 2,
      height: viewport.height + margin * 2,
    };
    const hit: number[] = [];
    for (let i = 0; i < this.n; i++) {
      const j = (i + 1) % this.n;
      const p = { x: this.xs[i]!, y: this.ys[i]! };
      const q = { x: this.xs[j]!, y: this.ys[j]! };
      if (inBox(p, view) || inBox(q, view) || segmentHitsBox(p, q, view)) {
        hit.push((this.s[i]! / this.length) * TAU, (this.s[i + 1]! / this.length) * TAU);
      }
    }
    if (hit.length === 0) return { from: 0, to: 0 };
    const sorted = hit.map(normAngle).sort((a, b) => a - b);
    // 一番大きいすき間の外側が、見えている範囲
    let gap = -1;
    let at = 0;
    for (let i = 0; i < sorted.length; i++) {
      const next = i + 1 < sorted.length ? sorted[i + 1]! : sorted[0]! + TAU;
      if (next - sorted[i]! > gap) {
        gap = next - sorted[i]!;
        at = i;
      }
    }
    return { from: sorted[(at + 1) % sorted.length]!, to: sorted[at]! };
  }
  onScreen(viewport: Viewport): boolean {
    const view = { x: 0, y: 0, width: viewport.width, height: viewport.height };
    for (let i = 0; i < this.n; i++) {
      const j = (i + 1) % this.n;
      const p = { x: this.xs[i]!, y: this.ys[i]! };
      if (inBox(p, view) || segmentHitsBox(p, { x: this.xs[j]!, y: this.ys[j]! }, view)) return true;
    }
    return false;
  }
  near(viewport: Viewport, reach: number): boolean {
    const b = this.box;
    return (
      b.x + b.width + reach >= 0 &&
      b.x - reach <= viewport.width &&
      b.y + b.height + reach >= 0 &&
      b.y - reach <= viewport.height
    );
  }
  /** 高さ h の線(閉じた点の列) */
  offset(h: number): Point[] {
    const off = h - this.r;
    return Array.from({ length: this.n }, (_, i) => ({
      x: this.xs[i]! + off * this.nx[i]!,
      y: this.ys[i]! + off * this.ny[i]!,
    }));
  }
  obstacle(h0: number, h1: number): Obstacle {
    return { kind: "band", outer: this.offset(h1), inner: h0 > 0 ? this.offset(h0) : null };
  }
  bounds(): Box {
    return { ...this.box };
  }
}

function inBox(p: Point, b: Box): boolean {
  return p.x >= b.x && p.x <= b.x + b.width && p.y >= b.y && p.y <= b.y + b.height;
}

/** ワールド座標の環のトラック */
export function worldTrack(ring: RingLayout): Track {
  return ring.path ? new PathTrack(ring.path) : new CircleTrack(ring.cx, ring.cy, ring.r);
}

/** 画面座標の環のトラック(円は今までと同じく、中心を worldToScreen で写し、半径を r × k にする) */
export function screenTrack(ring: RingLayout, camera: Camera): Track {
  if (ring.path) return new PathTrack(ring.path.map((p) => worldToScreen(camera, p)));
  const c = worldToScreen(camera, { x: ring.cx, y: ring.cy });
  return new CircleTrack(c.x, c.y, ring.r * camera.k);
}
