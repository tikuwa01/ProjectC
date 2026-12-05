// 下見で選んだ遺伝子が、詳細パネルやタグの一覧に隠れるときだけ、地図を最小限ずらす量(SPEC.md 3章、DESIGN.md 4.3)。
// 画面を使わない純粋な関数。倍率は変えない(平行に動かすだけ)。

import { freeArea, type Insets } from "../focus/viewFor";
import type { Point, Viewport } from "./camera";

/** 見える範囲の縁から、これだけ内側に収める */
export const REVEAL_MARGIN_PX = 12;

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** 覆う分を辺ごとに合わせる(大きい方) */
export function mergeInsets(...list: Insets[]): Insets {
  const out: Insets = {};
  for (const side of ["left", "top", "right", "bottom"] as const) {
    const v = Math.max(0, ...list.map((i) => i[side] ?? 0));
    if (v > 0) out[side] = v;
  }
  return out;
}

/**
 * 1つの軸: [lo, hi] を [freeLo, freeHi] に入れる最小のずらし。
 * 入りきらないときは、目盛り(tick)の側の端から、見える範囲の長さの分だけを入れる。
 */
function shift1d(lo: number, hi: number, tick: number, freeLo: number, freeHi: number): number {
  const room = freeHi - freeLo;
  if (room <= 0) return 0;
  if (hi - lo > room) {
    if (tick - lo <= hi - tick) hi = lo + room;
    else lo = hi - room;
  }
  if (lo < freeLo) return freeLo - lo;
  if (hi > freeHi) return freeHi - hi;
  return 0;
}

/**
 * 目盛り(tick)とラベルの箱(label)を、覆われていない範囲(余白 margin)に入れるための、地図のずらし(px)。
 * 隠れていなければ 0, 0。
 */
export function revealShift(
  tick: Point,
  label: Box,
  viewport: Viewport,
  insets: Insets,
  margin = REVEAL_MARGIN_PX,
): { dx: number; dy: number } {
  const a = freeArea(viewport, insets);
  const lo = { x: Math.min(tick.x, label.x), y: Math.min(tick.y, label.y) };
  const hi = { x: Math.max(tick.x, label.x + label.width), y: Math.max(tick.y, label.y + label.height) };
  return {
    dx: shift1d(lo.x, hi.x, tick.x, a.left + margin, a.left + a.width - margin),
    dy: shift1d(lo.y, hi.y, tick.y, a.top + margin, a.top + a.height - margin),
  };
}
