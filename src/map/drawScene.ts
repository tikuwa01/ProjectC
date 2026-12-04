// 細菌一覧(L0)を描く(DESIGN.md 4.2)。データはすべて引数で受け取る(DESIGN.md 4.7)。
// 図形は screenGeometry で画面の近くだけの点列にしてから描く(1万倍でも崩れないように)。

import type { BacteriumLayout, RingLayout } from "../model/layout";
import type { Strain } from "../model/types";
import { type Camera, type Point, type Viewport, worldToScreen } from "./camera";
import { capsuleOutline, circleOutline, clipClosedPolyline, clipPolygon, clipRect, type Rect } from "./screenGeometry";

export const COLORS = {
  background: "#f9fafb",
  bodyFill: "#dcfce7",
  bodyStroke: "#16a34a",
  placeholderFill: "#e5e7eb",
  placeholderStroke: "#c4c8cf",
  ring: "#374151",
  absentFrame: "#9ca3af",
  label: "#1f2937",
  placeholderLabel: "#6b7280",
} as const;

export interface Scene {
  bacteria: BacteriumLayout[];
  strains: Strain[];
}

function fillOutline(ctx: CanvasRenderingContext2D, outline: Point[], rect: Rect, color: string): void {
  const poly = clipPolygon(outline, rect);
  if (poly.length < 3) return;
  ctx.beginPath();
  ctx.moveTo(poly[0]!.x, poly[0]!.y);
  for (const p of poly.slice(1)) ctx.lineTo(p.x, p.y);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function strokeOutline(
  ctx: CanvasRenderingContext2D,
  outline: Point[],
  rect: Rect,
  color: string,
  width: number,
): void {
  if (outline.length < 2) return;
  ctx.beginPath();
  for (const run of clipClosedPolyline(outline, rect)) {
    ctx.moveTo(run[0]!.x, run[0]!.y);
    for (const p of run.slice(1)) ctx.lineTo(p.x, p.y);
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function drawRing(ctx: CanvasRenderingContext2D, ring: RingLayout, camera: Camera, rect: Rect): void {
  const c = worldToScreen(camera, { x: ring.cx, y: ring.cy });
  const outline = circleOutline(c.x, c.y, ring.r * camera.k, rect);
  if (ring.present) {
    strokeOutline(ctx, outline, rect, COLORS.ring, ring.kind === "chromosome" ? 2 : 1.5);
  } else {
    ctx.save();
    ctx.setLineDash([4, 4]);
    strokeOutline(ctx, outline, rect, COLORS.absentFrame, 1.5);
    ctx.restore();
  }
}

export function drawScene(ctx: CanvasRenderingContext2D, scene: Scene, camera: Camera, viewport: Viewport): void {
  const rect = clipRect(viewport.width, viewport.height);
  ctx.fillStyle = COLORS.background;
  ctx.fillRect(0, 0, viewport.width, viewport.height);
  ctx.lineJoin = "round";

  const names = new Map(scene.strains.map((s) => [s.id, s.displayName]));
  for (const b of scene.bacteria) {
    const tl = worldToScreen(camera, { x: b.body.x, y: b.body.y });
    const w = b.body.width * camera.k;
    const h = b.body.height * camera.k;
    const outline = capsuleOutline(tl.x, tl.y, w, h, rect);
    fillOutline(ctx, outline, rect, b.available ? COLORS.bodyFill : COLORS.placeholderFill);
    strokeOutline(ctx, outline, rect, b.available ? COLORS.bodyStroke : COLORS.placeholderStroke, 2);
    for (const ring of b.rings) drawRing(ctx, ring, camera, rect);

    // 株名(L0 のラベル)。体の下に出す。体が小さすぎるときと、大きく写って画面外のときは出さない
    const labelY = tl.y + h + 20;
    const labelX = tl.x + w / 2;
    if (w >= 40 && labelY > -20 && labelY < viewport.height + 20 && labelX > -400 && labelX < viewport.width + 400) {
      ctx.fillStyle = b.available ? COLORS.label : COLORS.placeholderLabel;
      ctx.font = `${b.available ? "600 " : ""}14px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(names.get(b.strainId) ?? b.strainId, labelX, labelY);
    }
  }
}
