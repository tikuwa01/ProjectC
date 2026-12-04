// 当たり判定(画面の点 → どの細菌の体の中か)。

import type { BacteriumLayout, Box } from "../model/layout";
import type { Point } from "./camera";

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
