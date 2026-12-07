// 細菌一覧(L0)を描く(DESIGN.md 4.2)。データはすべて引数で受け取る(DESIGN.md 4.7)。
// 図形は screenGeometry で画面の近くだけの点列にしてから描く(1万倍でも崩れないように)。

import type { GeneStore } from "../model/geneStore";
import type { BacteriumLayout, RingLayout } from "../model/layout";
import type { Strain } from "../model/types";
import type { DisplayMode } from "./displayName";
import { type DrawnLabel, type DrawnMark, type DrawnNote, drawGenes } from "./drawGenes";
import { niceScaleBar, ringBpPerPx, type ScaleBar } from "./scaleBar";
import { l1Alpha } from "./semantic";
import { type Camera, type Point, type Viewport, worldToScreen } from "./camera";
import { projectionFor } from "../model/projection";
import {
  arcRuns,
  capsuleOutline,
  circleOutline,
  clipClosedPolyline,
  clipPolygon,
  clipRect,
  type Rect,
} from "./screenGeometry";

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
  genes: GeneStore;
  /** マウスを乗せているもの(押せる手応え。Q-16): 菌の id と、ラベルの key(DrawnLabel.key) */
  hover?: { strainId: string | null; labelKey: string | null; geneId?: string | null };
  /** 注目している遺伝子の id(L2 で濃い青にする) */
  focusGeneId?: string | null;
  /** 役割タグの絞り込み(F-05)で選んだタグ */
  filter?: ReadonlySet<string> | null;
  /** 表示名(F-06) */
  display?: DisplayMode;
  /** 探す文字の絞り込み(F-08): 当てはまる遺伝子の id(多すぎて出さないときは空)。null なら絞り込みなし */
  search?: ReadonlySet<string> | null;
  /** 「探す」の窓で選んでいる候補(地図でも目立たせる) */
  searchActive?: string | null;
}

/** 描いた結果のうち、画面の外(読み上げ・縮尺バー・テスト)へ伝えるもの */
export interface SceneInfo {
  labels: DrawnLabel[];
  /** 描いた目盛り・帯(押せる場所) */
  marks: DrawnMark[];
  notes: DrawnNote[];
  scaleBar: (ScaleBar & { ringName: string; alpha: number; emphasized: boolean }) | null;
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
  const width = ring.kind === "chromosome" ? 2 : 1.5;
  const compressed = ring.present && ring.length !== null ? projectionFor(ring).compressed : [];
  if (ring.present && compressed.length > 0) {
    // 遺伝子強調モード(F-10): 縮めた区間は点線、それ以外は実線
    drawEmphasizedRing(ctx, ring, c, ring.r * camera.k, rect, width);
  } else if (ring.present) {
    strokeOutline(ctx, outline, rect, COLORS.ring, width);
  } else {
    ctx.save();
    ctx.setLineDash([4, 4]);
    strokeOutline(ctx, outline, rect, COLORS.absentFrame, 1.5);
    ctx.restore();
  }
}

/** 遺伝子強調モードの環: 縮めた区間を点線、拡大した区間を実線で描く(SPEC.md 4章 F-10) */
function drawEmphasizedRing(
  ctx: CanvasRenderingContext2D,
  ring: RingLayout,
  c: Point,
  ringPx: number,
  rect: Rect,
  width: number,
): void {
  const proj = projectionFor(ring);
  const arcs = proj.compressed.map((s) => proj.arcOf(s)).sort((a, b) => a.start - b.start);
  const stroke = (runs: Point[][]) => {
    ctx.beginPath();
    for (const run of runs) {
      ctx.moveTo(run[0]!.x, run[0]!.y);
      for (const p of run.slice(1)) ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
  };
  ctx.save();
  ctx.strokeStyle = COLORS.ring;
  ctx.lineWidth = width;
  ctx.lineCap = "butt";
  // 実線: 縮めた区間の間(arcs は角度の順。最後の区間の終わりから、1周して最初の区間の始まりまで)
  const solid: Point[][] = [];
  for (let i = 0; i < arcs.length; i++) {
    const from = arcs[i]!.end;
    let to = arcs[(i + 1) % arcs.length]!.start;
    while (to < from) to += Math.PI * 2;
    if (to - from > 1e-9) solid.push(...arcRuns(c.x, c.y, ringPx, from, to, rect));
  }
  stroke(solid);
  ctx.setLineDash([6, 5]);
  ctx.lineWidth = Math.max(1, width - 0.5);
  stroke(arcs.flatMap((a) => arcRuns(c.x, c.y, ringPx, a.start, a.end, rect)));
  ctx.restore();
}

export function drawScene(ctx: CanvasRenderingContext2D, scene: Scene, camera: Camera, viewport: Viewport): SceneInfo {
  const rect = clipRect(viewport.width, viewport.height);
  ctx.fillStyle = COLORS.background;
  ctx.fillRect(0, 0, viewport.width, viewport.height);
  ctx.lineJoin = "round";

  const names = new Map(scene.strains.map((s) => [s.id, s.displayName]));
  const looks = new Map(scene.strains.map((s) => [s.id, s.appearance]));
  for (const b of scene.bacteria) {
    const tl = worldToScreen(camera, { x: b.body.x, y: b.body.y });
    const w = b.body.width * camera.k;
    const h = b.body.height * camera.k;
    const outline = capsuleOutline(tl.x, tl.y, w, h, rect);
    // 体の色は株ごと(SPEC.md 4章。appearance がなければ既定の色)
    const look = looks.get(b.strainId);
    const fill = b.available ? (look?.fill ?? COLORS.bodyFill) : COLORS.placeholderFill;
    const stroke = b.available ? (look?.stroke ?? COLORS.bodyStroke) : COLORS.placeholderStroke;
    fillOutline(ctx, outline, rect, fill);
    // マウスを乗せた、寄れる菌は縁を太くする
    const hovered = b.available && scene.hover?.strainId === b.strainId;
    strokeOutline(ctx, outline, rect, stroke, hovered ? 3.5 : 2);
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

  // 株のレベル(L1): 染色体の環が画面上で大きくなった細菌だけ
  const info: SceneInfo = { labels: [], marks: [], notes: [], scaleBar: null };
  const repliconNames = new Map(scene.strains.flatMap((s) => s.replicons.map((r) => [r.id, r.name] as const)));
  let viewing: { ring: RingLayout; dist: number; rPx: number; alpha: number } | null = null;
  const center = { x: viewport.width / 2, y: viewport.height / 2 };
  for (const b of scene.bacteria) {
    const chr = b.rings[0];
    if (!chr) continue;
    const alpha = l1Alpha(chr.r * camera.k);
    if (alpha <= 0) continue;
    drawGenes(ctx, b.rings, scene.genes, camera, viewport, rect, alpha, info.labels, info.notes, {
      hoverLabel: scene.hover?.labelKey,
      hoverGene: scene.hover?.geneId ?? null,
      marks: info.marks,
      focusGeneId: scene.focusGeneId,
      filter: scene.filter,
      display: scene.display,
      search: scene.search ?? null,
      searchActive: scene.searchActive ?? null,
    });
    // 縮尺バーの「見ている環」: 画面の中心に一番近い環(中心が環の中なら距離 0)
    for (const ring of b.rings) {
      if (!ring.present || ring.length === null) continue;
      const c = worldToScreen(camera, { x: ring.cx, y: ring.cy });
      const rPx = ring.r * camera.k;
      const dist = Math.max(0, Math.hypot(c.x - center.x, c.y - center.y) - rPx);
      if (!viewing || dist < viewing.dist || (dist === viewing.dist && rPx > viewing.rPx))
        viewing = { ring, dist, rPx, alpha };
    }
  }
  if (viewing && viewing.ring.length !== null) {
    info.scaleBar = {
      ...niceScaleBar(ringBpPerPx({ length: viewing.ring.length, repliconId: viewing.ring.repliconId }, viewing.rPx)),
      ringName: repliconNames.get(viewing.ring.repliconId) ?? "",
      alpha: viewing.alpha,
      // 遺伝子強調モード(F-10): 縮尺は遺伝子の中のもの
      emphasized: projectionFor(viewing.ring).compressed.length > 0,
    };
  }
  return info;
}
