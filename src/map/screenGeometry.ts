// 大きく写る図形を、画面の近くだけの折れ線・多角形にする(DESIGN.md 4.2「カメラからの相対座標で描く」)。
// 1万倍では環の半径が数十万px、位置のずれが数百万px になる。そのままキャンバスに渡すと、
// ブラウザによっては線が欠けたり消えたりする。そこで JS の倍精度で画面座標を計算し、
// 画面(と余白)の外を切り落としてから描く。キャンバスに渡す座標は、いつも画面の近くに収まる。

import type { Point } from "./camera";

/** 切り抜きの矩形(画面座標) */
export interface Rect {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** 本当の輪郭からのずれの上限(px) */
export const MAX_ERROR_PX = 0.25;
/** 画面の外に残す余白(px)。線の太さや丸めのはみ出しを隠すため */
export const CLIP_MARGIN_PX = 64;

export function clipRect(width: number, height: number, margin = CLIP_MARGIN_PX): Rect {
  return { minX: -margin, minY: -margin, maxX: width + margin, maxY: height + margin };
}

/** 弧の分け方: 矢高(弧と弦のすき間)が maxSagitta 以下になる角度の刻み */
function stepFor(r: number, maxSagitta: number, cap: number): number {
  if (r <= maxSagitta) return cap;
  return Math.min(cap, 2 * Math.acos(1 - maxSagitta / r));
}

function boxNear(a: Point, b: Point, pad: number, rect: Rect): boolean {
  return (
    Math.max(a.x, b.x) + pad >= rect.minX &&
    Math.min(a.x, b.x) - pad <= rect.maxX &&
    Math.max(a.y, b.y) + pad >= rect.minY &&
    Math.min(a.y, b.y) - pad <= rect.maxY
  );
}

/**
 * 弧(数学の角度。a0 から a1 へ、a1 > a0)を点に分ける。最後の点は含めない。
 * 画面の近くは細かく(ずれ MAX_ERROR_PX 以下)、遠くは粗く(ずれは余白の半分以下)分ける。
 */
export function sampleArc(cx: number, cy: number, r: number, a0: number, a1: number, rect: Rect): Point[] {
  const at = (a: number): Point => ({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
  const coarse = stepFor(r, CLIP_MARGIN_PX / 2, Math.PI / 8);
  const fine = stepFor(r, MAX_ERROR_PX, Math.PI / 32);
  const out: Point[] = [];
  const n = Math.max(1, Math.ceil((a1 - a0) / coarse));
  const step = (a1 - a0) / n;
  for (let i = 0; i < n; i++) {
    const s = a0 + i * step;
    const p = at(s);
    const q = at(s + step);
    out.push(p);
    // 弦が画面の近く(矢高の分の余裕を含む)を通るときだけ、細かく分け直す
    if (boxNear(p, q, CLIP_MARGIN_PX / 2, rect)) {
      const m = Math.ceil(step / fine);
      for (let j = 1; j < m; j++) out.push(at(s + (step * j) / m));
    }
  }
  return out;
}

/** 円の輪郭(閉じた点列、時計回りかどうかは問わない) */
export function circleOutline(cx: number, cy: number, r: number, rect: Rect): Point[] {
  if (cx + r < rect.minX || cx - r > rect.maxX || cy + r < rect.minY || cy - r > rect.maxY) return [];
  return sampleArc(cx, cy, r, 0, Math.PI * 2, rect);
}

/** カプセル形(高さの半分の丸みの角丸箱)の輪郭。幅が高さより小さいときは円になる */
export function capsuleOutline(x: number, y: number, width: number, height: number, rect: Rect): Point[] {
  if (x + width < rect.minX || x > rect.maxX || y + height < rect.minY || y > rect.maxY) return [];
  const r = Math.min(width, height) / 2;
  const cy = y + height / 2;
  const left = x + r;
  const right = x + width - r;
  // 右の半円(上から下へ)→ 下の辺 → 左の半円(下から上へ)→ 上の辺
  return [
    ...sampleArc(right, cy, r, -Math.PI / 2, Math.PI / 2, rect),
    { x: right, y: cy + r },
    ...sampleArc(left, cy, r, Math.PI / 2, (Math.PI * 3) / 2, rect),
    { x: left, y: cy - r },
  ];
}

type Edge = (p: Point) => boolean;

/** 凸な多角形を矩形で切り抜く(Sutherland–Hodgman)。塗りに使う */
export function clipPolygon(points: Point[], rect: Rect): Point[] {
  const edges: [Edge, (a: Point, b: Point) => Point][] = [
    [(p) => p.x >= rect.minX, (a, b) => lerpX(a, b, rect.minX)],
    [(p) => p.x <= rect.maxX, (a, b) => lerpX(a, b, rect.maxX)],
    [(p) => p.y >= rect.minY, (a, b) => lerpY(a, b, rect.minY)],
    [(p) => p.y <= rect.maxY, (a, b) => lerpY(a, b, rect.maxY)],
  ];
  let out = points;
  for (const [inside, cross] of edges) {
    const input = out;
    out = [];
    for (let i = 0; i < input.length; i++) {
      const cur = input[i]!;
      const prev = input[(i + input.length - 1) % input.length]!;
      if (inside(cur)) {
        if (!inside(prev)) out.push(cross(prev, cur));
        out.push(cur);
      } else if (inside(prev)) {
        out.push(cross(prev, cur));
      }
    }
    if (out.length === 0) return [];
  }
  return out;
}

function lerpX(a: Point, b: Point, x: number): Point {
  const t = (x - a.x) / (b.x - a.x);
  return { x, y: a.y + (b.y - a.y) * t };
}

function lerpY(a: Point, b: Point, y: number): Point {
  const t = (y - a.y) / (b.y - a.y);
  return { x: a.x + (b.x - a.x) * t, y };
}

/** 線分を矩形で切り抜く(Liang–Barsky)。外なら null */
function clipSegment(a: Point, b: Point, rect: Rect): [Point, Point] | null {
  let t0 = 0;
  let t1 = 1;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const tests: [number, number][] = [
    [-dx, a.x - rect.minX],
    [dx, rect.maxX - a.x],
    [-dy, a.y - rect.minY],
    [dy, rect.maxY - a.y],
  ];
  for (const [p, q] of tests) {
    if (p === 0) {
      if (q < 0) return null;
    } else {
      const t = q / p;
      if (p < 0) t0 = Math.max(t0, t);
      else t1 = Math.min(t1, t);
      if (t0 > t1) return null;
    }
  }
  // 切らなかった端は元の点をそのまま使う(計算し直すと丸めの差が出て、隣の線分とつながらなくなる)
  return [t0 === 0 ? a : { x: a.x + dx * t0, y: a.y + dy * t0 }, t1 === 1 ? b : { x: a.x + dx * t1, y: a.y + dy * t1 }];
}

/**
 * 環の一部の弧(角度は「0 が真上、時計回り」、a1 > a0)の、矩形の中にある部分を折れ線の集まりで返す。
 * 遺伝子強調モードの、縮めた区間の点線に使う(F-10)
 */
export function arcRuns(cx: number, cy: number, r: number, a0: number, a1: number, rect: Rect): Point[][] {
  if (cx + r < rect.minX || cx - r > rect.maxX || cy + r < rect.minY || cy - r > rect.maxY) return [];
  const m0 = a0 - Math.PI / 2;
  const m1 = a1 - Math.PI / 2;
  const pts = sampleArc(cx, cy, r, m0, m1, rect);
  pts.push({ x: cx + r * Math.cos(m1), y: cy + r * Math.sin(m1) });
  const runs: Point[][] = [];
  let run: Point[] | null = null;
  for (let i = 0; i + 1 < pts.length; i++) {
    const seg = clipSegment(pts[i]!, pts[i + 1]!, rect);
    if (!seg) {
      run = null;
      continue;
    }
    const [p, q] = seg;
    const last = run?.[run.length - 1];
    if (run && last && last.x === p.x && last.y === p.y) run.push(q);
    else {
      run = [p, q];
      runs.push(run);
    }
  }
  return runs;
}

/** 閉じた輪郭のうち、矩形の中にある部分を折れ線の集まりで返す。輪郭の線に使う(切り口の線は描かない) */
export function clipClosedPolyline(points: Point[], rect: Rect): Point[][] {
  const runs: Point[][] = [];
  let run: Point[] | null = null;
  for (let i = 0; i < points.length; i++) {
    const seg = clipSegment(points[i]!, points[(i + 1) % points.length]!, rect);
    if (!seg) {
      run = null;
      continue;
    }
    const [p, q] = seg;
    const last = run?.[run.length - 1];
    if (run && last && last.x === p.x && last.y === p.y) {
      run.push(q);
    } else {
      run = [p, q];
      runs.push(run);
    }
  }
  // 最初と最後がつながるなら1本にする
  if (runs.length > 1) {
    const first = runs[0]!;
    const lastRun = runs[runs.length - 1]!;
    const end = lastRun[lastRun.length - 1]!;
    if (end.x === first[0]!.x && end.y === first[0]!.y) {
      runs[0] = [...lastRun, ...first.slice(1)];
      runs.pop();
    }
  }
  return runs;
}

/**
 * 環に沿った扇形の帯の輪郭(中心 cx, cy、半径 r0〜r1、角度 a0〜a1。角度は「0 が真上、時計回り」)。
 * 遺伝子の本当の長さの目盛りに使う。
 */
export function annularSectorOutline(
  cx: number,
  cy: number,
  r0: number,
  r1: number,
  a0: number,
  a1: number,
  rect: Rect,
): Point[] {
  if (cx + r1 < rect.minX || cx - r1 > rect.maxX || cy + r1 < rect.minY || cy - r1 > rect.maxY) return [];
  // 「0 が真上、時計回り」→ 数学の角度(0 が右、y が下向きの画面では時計回り)は θ - π/2
  const m0 = a0 - Math.PI / 2;
  const m1 = a1 - Math.PI / 2;
  const outer = sampleArc(cx, cy, r1, m0, m1, rect);
  outer.push({ x: cx + r1 * Math.cos(m1), y: cy + r1 * Math.sin(m1) });
  const inner = sampleArc(cx, cy, r0, m0, m1, rect);
  inner.push({ x: cx + r0 * Math.cos(m1), y: cy + r0 * Math.sin(m1) });
  return [...outer, ...inner.reverse()];
}

/**
 * 鎖の向きの矢印の形の帯(L2)。annularSectorOutline と同じ帯の先(dir が 1 なら a1 の側、-1 なら a0 の側)を、
 * 長さ head(角度)の矢じりにする。矢じりの先は帯の太さの真ん中。head は弧の長さの 0.9 倍までに抑える。
 */
export function arrowSectorOutline(
  cx: number,
  cy: number,
  r0: number,
  r1: number,
  a0: number,
  a1: number,
  head: number,
  dir: 1 | -1,
  rect: Rect,
): Point[] {
  if (cx + r1 < rect.minX || cx - r1 > rect.maxX || cy + r1 < rect.minY || cy - r1 > rect.maxY) return [];
  const h = Math.min(head, (a1 - a0) * 0.9);
  const at = (r: number, a: number): Point => ({ x: cx + r * Math.sin(a), y: cy - r * Math.cos(a) });
  const rm = (r0 + r1) / 2;
  // 体の部分(矢じりを除いた帯)
  const b0 = dir === 1 ? a0 : a0 + h;
  const b1 = dir === 1 ? a1 - h : a1;
  const m0 = b0 - Math.PI / 2;
  const m1 = b1 - Math.PI / 2;
  const outer = sampleArc(cx, cy, r1, m0, m1, rect);
  outer.push(at(r1, b1));
  const inner = sampleArc(cx, cy, r0, m0, m1, rect);
  inner.push(at(r0, b1));
  inner.reverse();
  const tip = at(rm, dir === 1 ? a1 : a0);
  // 外側の弧(b0→b1)→(+向きなら先)→ 内側の弧(b1→b0)→(−向きなら先)
  return dir === 1 ? [...outer, tip, ...inner] : [...outer, ...inner, tip];
}
