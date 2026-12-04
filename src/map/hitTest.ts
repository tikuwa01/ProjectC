// 当たり判定(画面の点 → どの細菌の体の中か)。

import type { BacteriumLayout, Box } from "../model/layout";
import type { Point } from "./camera";
import type { DrawnLabel } from "./drawGenes";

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

/** ワールドの点が入っている細菌(なければ undefined) */
export function bacteriumAt(list: BacteriumLayout[], world: Point): BacteriumLayout | undefined {
  return list.find((b) => pointInCapsule(world, b.body));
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
