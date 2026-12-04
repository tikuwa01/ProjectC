// カメラ(DESIGN.md 4.1)。d3-zoom と同じ形 {x, y, k}: 画面 = ワールド × k + (x, y)。

import type { Box } from "../model/layout";

export interface Camera {
  x: number;
  y: number;
  k: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface Viewport {
  width: number;
  height: number;
}

/** ズームの範囲: 全体表示の倍率に対する比(DESIGN.md 4.2) */
export const ZOOM_RANGE = { min: 0.5, max: 30_000 } as const;

export function worldToScreen(c: Camera, p: Point): Point {
  return { x: p.x * c.k + c.x, y: p.y * c.k + c.y };
}

export function screenToWorld(c: Camera, p: Point): Point {
  return { x: (p.x - c.x) / c.k, y: (p.y - c.y) / c.k };
}

/** box を画面の中央に、余白 padding(px)を残して収めるカメラ */
export function fitBounds(box: Box, viewport: Viewport, padding: number): Camera {
  const w = Math.max(1, viewport.width - padding * 2);
  const h = Math.max(1, viewport.height - padding * 2);
  const k = Math.min(w / box.width, h / box.height);
  return {
    k,
    x: viewport.width / 2 - (box.x + box.width / 2) * k,
    y: viewport.height / 2 - (box.y + box.height / 2) * k,
  };
}

/** 画面の点 at を動かさずに、倍率を factor 倍にする */
export function zoomAt(c: Camera, at: Point, factor: number): Camera {
  const w = screenToWorld(c, at);
  const k = c.k * factor;
  return { k, x: at.x - w.x * k, y: at.y - w.y * k };
}

/** 箱の集まりを囲む箱 */
export function unionBoxes(boxes: Box[]): Box {
  const minX = Math.min(...boxes.map((b) => b.x));
  const minY = Math.min(...boxes.map((b) => b.y));
  const maxX = Math.max(...boxes.map((b) => b.x + b.width));
  const maxY = Math.max(...boxes.map((b) => b.y + b.height));
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}
