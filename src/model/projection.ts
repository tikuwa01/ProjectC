// 環の「塩基の位置 → 角度」の変換(DESIGN.md 4.6.6 の準備)。
// 地図の上で遺伝子の位置を角度に直す所は、すべてここを通す。いまは等速(1塩基が同じ角度)の1種類だけ。
// P3 の遺伝子強調モード(F-10)では、遺伝子のない部分を縮める変換をここに足す。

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
  /** bp 塩基ぶんの角度(遺伝子の視点の窓の広さに使う。等速なら長さに比例する) */
  angleForBp(bp: number): number;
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
  };
  cache.set(length, p);
  return p;
}

/** 環の変換(いまはいつも等速) */
export function projectionFor(ring: { length: number | null }): Projection {
  return uniformProjection(ring.length!);
}
