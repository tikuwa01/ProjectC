// 当たり判定(画面の点 → どの細菌の体の中か)。

import type { BacteriumLayout, Box } from "../model/layout";
import type { Point } from "./camera";
import type { DrawnLabel, DrawnMark } from "./drawGenes";
import { pointInPolygon } from "./labels";
import { angleGap, CircleTrack, type Track } from "./track";

/** ラベルの当たり判定の広さ: 左右に足す px と、最低の高さ(スマートフォンで押しやすいように) */
export const LABEL_HIT = { padX: 6, minHeight: 32 } as const;

/** カプセル形(高さの半分の丸みの角丸箱)の中か */
export function pointInCapsule(p: Point, body: Box): boolean {
  const r = Math.min(body.width, body.height) / 2;
  const cy = body.y + body.height / 2;
  const left = body.x + r;
  const right = body.x + body.width - r;
  const nx = Math.min(Math.max(p.x, left), right);
  return Math.hypot(p.x - nx, p.y - cy) <= r;
}

/** 体の中か: 管の輪郭(弧菌・らせん菌)の多角形の中か、座布団(らせん菌)の円の中。ほかはカプセル形 */
export function pointInBody(p: Point, body: BacteriumLayout["body"]): boolean {
  if (!body.outline) return pointInCapsule(p, body);
  return pointInPolygon(p, body.outline) || (body.halo ?? []).some((h) => Math.hypot(p.x - h.cx, p.y - h.cy) <= h.r);
}

/** ワールドの点が入っている細菌(なければ undefined) */
export function bacteriumAt(list: BacteriumLayout[], world: Point): BacteriumLayout | undefined {
  return list.find((b) => pointInBody(world, b.body));
}

/** 画面の点にある、押せるラベル(重なるときは、ラベルの中心に一番近いもの。周辺の遺伝子だけのラベルは除く) */
export function labelAt(labels: readonly DrawnLabel[], p: Point): DrawnLabel | undefined {
  let best: DrawnLabel | undefined;
  let bestDist = Infinity;
  for (const l of labels) {
    if (!l.clickable) continue;
    const { x, y, width, height } = l.box;
    const cy = y + height / 2;
    const h = Math.max(height, LABEL_HIT.minHeight);
    if (p.x < x - LABEL_HIT.padX || p.x > x + width + LABEL_HIT.padX || Math.abs(p.y - cy) > h / 2) continue;
    const d = Math.hypot(p.x - (x + width / 2), p.y - cy);
    if (d < bestDist) {
      best = l;
      bestDist = d;
    }
  }
  return best;
}

/** 目盛り・帯の当たり判定の広さ(px): マウスは目盛りのまわり 3px、指(タッチ・ペン)は 10px(SPEC.md 4章) */
export const MARK_HIT_PAD = { mouse: 3, touch: 10 } as const;

/** 目盛り・帯のトラック(描いたときのもの。古い形の印は中心と半径の円) */
export function markTrack(m: DrawnMark): Track {
  return m.track ?? new CircleTrack(m.center.x, m.center.y, 0);
}

/** 押した点から目盛り・帯までの距離(px)。中なら 0 */
export function markDistance(m: DrawnMark, p: Point): number {
  return markTrack(m).markDistance(p, m.r0, m.r1, m.a0, m.a1);
}

/** 画面の点にある、押せる目盛り・帯。範囲(pad)に入ったもののうち、いちばん近い1つ */
export function markAt(marks: readonly DrawnMark[], p: Point, pad: number): DrawnMark | undefined {
  let best: DrawnMark | undefined;
  let bestScore = Infinity;
  for (const m of marks) {
    if (!m.clickable) continue;
    const d = markDistance(m, p);
    if (d > pad) continue;
    // 同じ距離(重なった帯の中など)なら、目盛りの真ん中に近い方
    const score = d + 1e-3 * angleGap(markTrack(m).angleAt(p), (m.a0 + m.a1) / 2, (m.a0 + m.a1) / 2);
    if (score < bestScore) {
      best = m;
      bestScore = score;
    }
  }
  return best;
}
