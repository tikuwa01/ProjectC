// 環の「塩基の位置 → 角度」の変換(DESIGN.md 4.6.6)。
// 地図の上で遺伝子の位置を角度に直す所は、すべてここを通す。
// 通常は等速(1塩基が同じ角度)。遺伝子強調モード(F-10)では、遺伝子のない区間を縮める変換を使う。

import { type Arc, TAU } from "./geometry";

interface Span {
  start: number;
  end: number;
}

export interface Projection {
  /** 環の長さ(bp) */
  readonly length: number;
  /** 塩基 pos(1始まり)の始まりの角度(0 が真上、時計回り。0 以上 2π 未満) */
  angleOf(pos: number): number;
  /** 区間の弧(start の塩基の始まりから end の塩基の終わりまで。原点をまたぐと end は 2π を超える) */
  arcOf(span: Span): Arc;
  /** 角度 → その角度にある塩基(1〜length) */
  bpAt(angle: number): number;
  /** bp 塩基ぶんの角度(遺伝子の視点の窓の広さに使う)。強調モードでは遺伝子の中の縮尺 */
  angleForBp(bp: number): number;
  /** 遺伝子の中の倍率(等速なら 1)。縮尺バーと「1px あたりの塩基数」はこれで割る */
  readonly magnification: number;
  /** 縮めた区間(環の線を点線で描く)。等速なら空 */
  readonly compressed: readonly Span[];
  /** その塩基の所が、遺伝子と同じ倍率に近いか(周辺の遺伝子を描くか。倍率の半分以上) */
  magnifiedAt(pos: number): boolean;
}

const cache = new Map<number, Projection>();

/** 等速の変換(通常の表示) */
export function uniformProjection(length: number): Projection {
  const hit = cache.get(length);
  if (hit) return hit;
  const angleOf = (pos: number) => ((pos - 1) / length) * TAU;
  const p: Projection = {
    length,
    angleOf,
    arcOf(span) {
      const start = angleOf(span.start);
      const bp = span.start <= span.end ? span.end - span.start + 1 : length - span.start + 1 + span.end;
      const end = start + (bp / length) * TAU;
      return { start, end, mid: ((start + end) / 2) % TAU };
    },
    bpAt(angle) {
      const a = ((angle % TAU) + TAU) % TAU;
      return Math.min(length, Math.max(1, Math.floor((a / TAU) * length) + 1));
    },
    angleForBp: (bp) => (bp / length) * TAU,
    magnification: 1,
    compressed: [],
    magnifiedAt: () => true,
  };
  cache.set(length, p);
  return p;
}

/** 縮め方の決まりの値(SPEC.md 4章 F-10。実装の最初に画面で見比べて決めた) */
export const EMPHASIS = {
  /** これより短い区間は、遺伝子と同じ倍率でそのまま拡大する(bp) */
  T: 100,
  /** 長い区間の縮め方の指数(1/3 なら3乗根。2026-12-05 ユーザーの決定) */
  p: 1 / 3,
  /** 遺伝子側に割り当てる円周の割合の上限 */
  maxGeneShare: 0.6,
} as const;

/** 区間の長さ g(bp)→ 縮めたあとの長さ(倍率をかける前、bp の単位)。T でつながり、g が増えると必ず増える */
export function compressedLength(g: number, T: number = EMPHASIS.T, p: number = EMPHASIS.p): number {
  return g < T ? g : T * Math.pow(g / T, p);
}

/**
 * 遺伝子強調モードの変換(F-10)。targets(対象の遺伝子の区間。原点をまたいでもよい)を同じ倍率で拡大し、
 * 遺伝子どうしの間の区間を compressedLength で縮める。座標1はいつも角度 0(原点の印の位置は通常と同じ)。
 * 対象がないとき、縮める区間がないときは等速。
 */
export function emphasizedProjection(
  length: number,
  targets: readonly Span[],
  T: number = EMPHASIS.T,
  p: number = EMPHASIS.p,
): Projection {
  // x = 塩基の始まりの位置(0 始まり)。遺伝子 [start-1, end) を、原点をまたぐなら end + length まで伸ばす
  const iv = targets
    .map((t) => {
      const a = t.start - 1;
      const b = t.start <= t.end ? t.end : t.end + length;
      return [a, b] as [number, number];
    })
    .sort((p, q) => p[0] - q[0]);
  // 重なる・接する遺伝子はつなぐ(1周を超える分も考える)
  const merged: [number, number][] = [];
  for (const [a, b] of iv) {
    const last = merged[merged.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else merged.push([a, b]);
  }
  while (merged.length > 1 && merged[merged.length - 1]![1] >= merged[0]![0] + length) {
    const last = merged.pop()!;
    merged[0] = [Math.min(merged[0]![0], last[0] - length), Math.max(merged[0]![1], last[1] - length)];
  }
  if (merged.length === 0 || merged[0]![1] - merged[0]![0] >= length) return uniformProjection(length);
  // 区切り: 遺伝子と間を交互に。x は merged[0] の始まりから1周
  const xs: number[] = [];
  const units: number[] = []; // 各区切りの長さ(縮めたあと、倍率の前)
  const isGap: boolean[] = [];
  const raw: number[] = [];
  let geneBp = 0;
  for (let i = 0; i < merged.length; i++) {
    const [a, b] = merged[i]!;
    const next = i + 1 < merged.length ? merged[i + 1]![0] : merged[0]![0] + length;
    xs.push(a);
    units.push(b - a);
    raw.push(b - a);
    isGap.push(false);
    geneBp += b - a;
    if (next > b) {
      xs.push(b);
      units.push(compressedLength(next - b, T, p));
      raw.push(next - b);
      isGap.push(true);
    }
  }
  xs.push(merged[0]![0] + length);
  const gapUnits = units.reduce((s, u, i) => s + (isGap[i] ? u : 0), 0);
  const total = geneBp + gapUnits;
  if (total >= length - 1e-6) return uniformProjection(length); // 縮める区間がない
  // 倍率: 全部で1周。ただし遺伝子側は円周の maxGeneShare まで(超える分は区間に配る)
  let M = TAU / total;
  let gapScale = M;
  if ((M * geneBp) / TAU > EMPHASIS.maxGeneShare) {
    M = (EMPHASIS.maxGeneShare * TAU) / geneBp;
    gapScale = ((1 - EMPHASIS.maxGeneShare) * TAU) / gapUnits;
  }
  // 各区切りの終わりまでの角度(xs[0] を 0 として)
  const angles = [0];
  for (let i = 0; i < units.length; i++) angles.push(angles[i]! + units[i]! * (isGap[i] ? gapScale : M));
  const x0 = xs[0]!;
  /** 1周の中の位置 x(x0 以上 x0+length 未満に直す)→ x0 から測った角度。周をまたぐと 2π を足す */
  const F = (x: number): number => {
    const turns = Math.floor((x - x0) / length);
    const u = x - turns * length;
    let lo = 0;
    let hi = xs.length - 2;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (xs[mid]! <= u) lo = mid;
      else hi = mid - 1;
    }
    const w = xs[lo + 1]! - xs[lo]!;
    const f = w > 0 ? (u - xs[lo]!) / w : 0;
    return turns * TAU + angles[lo]! + f * (angles[lo + 1]! - angles[lo]!);
  };
  const F0 = F(0);
  const wrap = (x: number) => ((x % length) + length) % length;
  const angleOf = (pos: number) => (((F(pos - 1) - F0) % TAU) + TAU) % TAU;
  const scaleOf = (i: number) => (isGap[i] ? (angles[i + 1]! - angles[i]!) / raw[i]! : M);
  return {
    length,
    angleOf,
    arcOf(span) {
      const start = angleOf(span.start);
      const endX = span.start <= span.end ? span.end : span.end + length;
      const end = start + (F(endX) - F(span.start - 1));
      return { start, end, mid: ((start + end) / 2) % TAU };
    },
    bpAt(angle) {
      const a = ((angle % TAU) + TAU) % TAU;
      // F(x) - F0 = a となる x(0 以上 length 未満)を探す
      let lo = 0;
      let hi = length;
      for (let i = 0; i < 60; i++) {
        const mid = (lo + hi) / 2;
        if (F(mid) - F0 <= a) lo = mid;
        else hi = mid;
      }
      return Math.min(length, Math.max(1, Math.floor(lo) + 1));
    },
    angleForBp: (bp) => bp * M,
    magnification: (M * length) / TAU,
    compressed: units.flatMap((_, i) =>
      isGap[i] && raw[i]! >= T ? [{ start: wrap(xs[i]!) + 1, end: wrap(xs[i + 1]! - 1) + 1 }] : [],
    ),
    magnifiedAt(pos) {
      const turns = Math.floor((pos - 1 - x0) / length);
      const u = pos - 1 - turns * length;
      let i = 0;
      while (i < xs.length - 2 && xs[i + 1]! <= u) i++;
      return scaleOf(i) >= M / 2;
    },
  };
}

/**
 * 2つの変換を t(0〜1)で混ぜる(切り替えのアニメーション用)。どちらも座標1が角度 0 で単調なので、
 * 角度を混ぜても並び順は変わらない
 */
export function blendProjection(a: Projection, b: Projection, t: number): Projection {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const mix = (x: number, y: number) => x + (y - x) * t;
  const angleOf = (pos: number) => mix(a.angleOf(pos), b.angleOf(pos));
  const length = a.length;
  const near = t < 0.5 ? a : b;
  return {
    length,
    angleOf,
    arcOf(span) {
      const p = a.arcOf(span);
      const q = b.arcOf(span);
      const start = mix(p.start, q.start);
      const end = start + mix(p.end - p.start, q.end - q.start);
      return { start, end, mid: ((start + end) / 2) % TAU };
    },
    bpAt(angle) {
      const x = ((angle % TAU) + TAU) % TAU;
      let lo = 1;
      let hi = length;
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        if (angleOf(mid) <= x) lo = mid;
        else hi = mid - 1;
      }
      return lo;
    },
    angleForBp: (bp) => mix(a.angleForBp(bp), b.angleForBp(bp)),
    magnification: mix(a.magnification, b.magnification),
    compressed: near.compressed,
    magnifiedAt: (pos) => near.magnifiedAt(pos),
  };
}

/**
 * いま使う変換の表(環の id → 変換)。地図(MapView)が強調モードと対象から作って入れる。
 * 入っていない環と、表がないときは等速
 */
let current: ReadonlyMap<string, Projection> | null = null;

export function setProjections(table: ReadonlyMap<string, Projection> | null): void {
  current = table;
}

/** 環の変換。強調モードの表にあればそれ、なければ等速 */
export function projectionFor(ring: { length: number | null; repliconId?: string }): Projection {
  const p = ring.repliconId !== undefined ? current?.get(ring.repliconId) : undefined;
  return p ?? uniformProjection(ring.length!);
}
