// 弧菌・らせん菌の体の形と、体に沿う環(体の形の型 段階 (2)。docs/DESIGN.md 2.6・docs/BODY_SHAPES_PLAN.md 2章・3.1)。
// 画面を使わない純粋な関数。体は「中心線のまわりの太さ一定の管」。弧菌の染色体の環は、中心線のまわりの閉曲線。

import { BODY_SIZE } from "./shapes";
import type { CellShape, ShapeParams } from "./types";

export interface Pt {
  x: number;
  y: number;
}

/** 型ごとの既定の数値と、読み込みで許す範囲(SPEC.md 7章) */
export const SHAPE_PARAMS: Readonly<
  Partial<Record<CellShape, Readonly<Record<keyof ShapeParams, { def: number; min: number; max: number } | undefined>>>>
> = {
  vibrio: {
    aspect: { def: 4.6, min: 2.5, max: 6 },
    bend: { def: 85, min: 30, max: 140 },
    waves: undefined,
    amplitude: undefined,
  },
  spiral: {
    aspect: { def: 9, min: 6, max: 14 },
    bend: undefined,
    waves: { def: 2, min: 1, max: 4 },
    amplitude: { def: 1.1, min: 0.5, max: 1.5 },
  },
};

function param(shape: CellShape, p: ShapeParams | undefined, key: keyof ShapeParams): number {
  const spec = SHAPE_PARAMS[shape]?.[key];
  if (!spec) throw new Error(`${shape} に ${key} はない`);
  return p?.[key] ?? spec.def;
}

/** 中心線の点の数(弧菌・らせん菌) */
const CENTERLINE_STEPS = { vibrio: 96, spiral: 192 } as const;

/** 中心線(体の太さ = 1 の単位。端の丸みは含まない)。弧菌は両端が上がった円弧、らせん菌は正弦の波 */
export function unitCenterline(shape: CellShape, p?: ShapeParams): Pt[] {
  const pts: Pt[] = [];
  if (shape === "vibrio") {
    const len = param(shape, p, "aspect") - 1;
    const th = (param(shape, p, "bend") * Math.PI) / 180;
    const R = len / th;
    const n = CENTERLINE_STEPS.vibrio;
    for (let i = 0; i <= n; i++) {
      const f = -th / 2 + (th * i) / n;
      pts.push({ x: R * Math.sin(f), y: -R * (1 - Math.cos(f)) });
    }
    return pts;
  }
  if (shape === "spiral") {
    const len = param(shape, p, "aspect") - 1;
    const waves = param(shape, p, "waves");
    const amp = param(shape, p, "amplitude");
    const n = CENTERLINE_STEPS.spiral;
    for (let i = 0; i <= n; i++) {
      const x = -len / 2 + (len * i) / n;
      pts.push({ x, y: amp * Math.sin((2 * Math.PI * waves * (x + len / 2)) / len) });
    }
    return pts;
  }
  if (shape === "rod") {
    // 桿菌(案4b の試し用。Q-37): 体の幅 300・高さ 180 のカプセルの、まっすぐな中心線
    const len = BODY_SIZE.rodWidth / BODY_SIZE.height - 1;
    return [
      { x: -len / 2, y: 0 },
      { x: len / 2, y: 0 },
    ];
  }
  throw new Error(`${shape} は中心線を持たない(今の式で描く)`);
}

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

/** 中心線を箱 (x, y, width, height) にいちばん大きく収める(縦横比を保つ)。ワールドの中心線と、体の太さ */
export function fitCenterline(
  line: readonly Pt[],
  box: { x: number; y: number; width: number; height: number },
): { line: Pt[]; thickness: number } {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const q of line) {
    minX = Math.min(minX, q.x - 0.5);
    maxX = Math.max(maxX, q.x + 0.5);
    minY = Math.min(minY, q.y - 0.5);
    maxY = Math.max(maxY, q.y + 0.5);
  }
  const s = Math.min(box.width / (maxX - minX), box.height / (maxY - minY));
  const ox = box.x + box.width / 2 - ((minX + maxX) / 2) * s;
  const oy = box.y + box.height / 2 - ((minY + maxY) / 2) * s;
  return { line: line.map((q) => ({ x: ox + q.x * s, y: oy + q.y * s })), thickness: s };
}

/** 中心線の各点の法線((dy, -dx)。右へ進む線では上向き) */
function normals(line: readonly Pt[]): Pt[] {
  const n = line.length;
  return line.map((_, i) => {
    const a = line[Math.max(0, i - 1)]!;
    const b = line[Math.min(n - 1, i + 1)]!;
    const len = dist(a, b) || 1;
    return { x: (b.y - a.y) / len, y: -(b.x - a.x) / len };
  });
}

/**
 * 中心線のまわり d の閉曲線: 上の線 → 右の丸 → 下の線 → 左の丸(画面の向き(y が下)で時計回り)。
 * capSteps は端の丸み(半円)の分割の数
 */
export function loopAround(line: readonly Pt[], d: number, capSteps = 48): Pt[] {
  const nor = normals(line);
  const n = line.length;
  const up = line.map((p, i) => ({ x: p.x + nor[i]!.x * d, y: p.y + nor[i]!.y * d }));
  const lo = line.map((p, i) => ({ x: p.x - nor[i]!.x * d, y: p.y - nor[i]!.y * d })).reverse();
  const cap = (c: Pt, n0: Pt) => {
    const a0 = Math.atan2(n0.y, n0.x);
    const out: Pt[] = [];
    for (let k = 1; k < capSteps; k++) {
      const a = a0 + (Math.PI * k) / capSteps;
      out.push({ x: c.x + d * Math.cos(a), y: c.y + d * Math.sin(a) });
    }
    return out;
  };
  return [...up, ...cap(line[n - 1]!, nor[n - 1]!), ...lo, ...cap(line[0]!, { x: -nor[0]!.x, y: -nor[0]!.y })];
}

/** 管の輪郭(太さ thickness。両端は丸い) */
export function tubeOutline(line: readonly Pt[], thickness: number): Pt[] {
  return loopAround(line, thickness / 2, 24);
}

/** 閉じた点の列を、周の長さで等間隔の n 点に作り直す(最初の点はそのまま) */
export function resampleClosed(pts: readonly Pt[], n: number): Pt[] {
  const m = pts.length;
  const s0: number[] = [];
  let total = 0;
  for (let i = 0; i < m; i++) {
    s0.push(total);
    total += dist(pts[i]!, pts[(i + 1) % m]!);
  }
  const out: Pt[] = [];
  let j = 0;
  for (let k = 0; k < n; k++) {
    const s = (k / n) * total;
    while (j < m - 1 && s0[j + 1]! <= s) j++;
    const a = pts[j]!;
    const b = pts[(j + 1) % m]!;
    const len = (j + 1 < m ? s0[j + 1]! : total) - s0[j]!;
    const f = len > 0 ? (s - s0[j]!) / len : 0;
    out.push({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });
  }
  return out;
}

/**
 * 原点の決まり(SPEC.md 4章): 囲む箱の中心を通る縦の線が、閉曲線の上側と交わる点。そこから始まる並びにする
 * (交わる辺の上に点を足す)。時計回りの向きはそのまま
 */
export function startAtOrigin(pts: readonly Pt[]): Pt[] {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  const cx = (minX + maxX) / 2;
  let best = -1;
  let bestY = Infinity;
  let bestPoint: Pt = pts[0]!;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    if ((a.x - cx) * (b.x - cx) > 0 || a.x === b.x) continue;
    const f = (cx - a.x) / (b.x - a.x);
    const y = a.y + (b.y - a.y) * f;
    if (y < bestY) {
      bestY = y;
      best = i;
      bestPoint = { x: cx, y };
    }
  }
  if (best < 0) return [...pts];
  const rest = [...pts.slice(best + 1), ...pts.slice(0, best + 1)];
  // 原点と同じ所にある点は重ねない
  return dist(rest[0]!, bestPoint) < 1e-9 ? rest : [bestPoint, ...rest];
}

/** 線の最小の曲がりの半径(まっすぐなら Infinity) */
export function minRadius(line: readonly Pt[]): number {
  let r = Infinity;
  for (let i = 1; i < line.length - 1; i++) {
    const a = line[i - 1]!;
    const b = line[i]!;
    const c = line[i + 1]!;
    const cross = Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
    if (cross > 1e-12) r = Math.min(r, (dist(a, b) * dist(b, c) * dist(c, a)) / (2 * cross));
  }
  return r;
}

export function lineLength(line: readonly Pt[]): number {
  let len = 0;
  for (let i = 1; i < line.length; i++) len += dist(line[i - 1]!, line[i]!);
  return len;
}

/** 線の始めから長さ len までの部分 */
export function lineHead(line: readonly Pt[], len: number): Pt[] {
  let acc = 0;
  for (let i = 1; i < line.length; i++) {
    const d = dist(line[i - 1]!, line[i]!);
    if (acc + d >= len) {
      const f = d > 0 ? (len - acc) / d : 0;
      const a = line[i - 1]!;
      const b = line[i]!;
      return [...line.slice(0, i), { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f }];
    }
    acc += d;
  }
  return [...line];
}

/** 線の始めから長さ s の点 */
export function pointAlong(line: readonly Pt[], s: number): Pt {
  return lineHead(line, Math.max(0, s)).at(-1)!;
}

/** 閉じた点の列の周の長さ */
export function closedLength(pts: readonly Pt[]): number {
  let len = 0;
  for (let i = 0; i < pts.length; i++) len += dist(pts[i]!, pts[(i + 1) % pts.length]!);
  return len;
}

/** 点から閉じた点の列(線)までの最短の距離 */
export function distanceToClosed(p: Pt, pts: readonly Pt[]): number {
  let best = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    const t = len2 > 0 ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0;
    best = Math.min(best, Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t)));
  }
  return best;
}
