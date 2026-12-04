// 株のレベル(L1)を描く(DESIGN.md 4.2・4.6.2): 遺伝子の目盛り、引き出し線つきのラベル、
// プラスミドの枠の「この株にはプラスミドなし」。L1 の濃さ(alpha)で重ねる。

import type { GeneStore } from "../model/geneStore";
import { spanArc } from "../model/geometry";
import type { RingLayout } from "../model/layout";
import type { PlacedGene } from "../model/types";
import { type Camera, type Point, type Viewport, worldToScreen } from "./camera";
import { groupTicks, layoutLabelAngles, type Tick } from "./labels";
import { annularSectorOutline, CLIP_MARGIN_PX, clipPolygon, type Rect } from "./screenGeometry";
import { visibleAngleRange } from "./semantic";

export const NO_PLASMID_TEXT = "この株にはプラスミドなし";

/** L1 の寸法(画面上の px) */
export const L1_STYLE = {
  /** 目盛りの長さ(+鎖は環の外側、−鎖は内側) */
  tickLength: 8,
  /** 目盛りの最小幅 */
  tickMinWidth: 2,
  /** ラベルを置く円: 環の半径 + これ */
  labelOffset: 28,
  /** 引き出し線の折れ目: 環の半径 + これ */
  leaderElbow: 14,
  labelFont: "12px system-ui, sans-serif",
  labelHeight: 16,
  noteFont: "12px system-ui, sans-serif",
} as const;

const COLORS = {
  tickInitial: "#2563eb",
  tickNeighbor: "#9ca3af",
  leader: "#9ca3af",
  label: "#1f2937",
  /** マウスを乗せたラベル(押せる手応え。Q-16) */
  labelHover: "#1d4ed8",
  note: "#6b7280",
} as const;

/** 描いたラベル(読み上げとテストのために画面の外へ伝える) */
export interface DrawnLabel {
  repliconId: string;
  text: string;
  symbols: string[];
  starts: number[];
  /** まとめた遺伝子の id(並び順) */
  geneIds: string[];
  /** ラベルを見分ける値(マウスを乗せたラベルの印に使う) */
  key: string;
  /** ラベルの矩形(画面座標) */
  box: { x: number; y: number; width: number; height: number };
  /** 環の中心(画面座標) */
  ringCenter: Point;
}

export interface DrawnNote {
  repliconId: string;
  text: string;
  x: number;
  y: number;
}

const polar = (c: Point, r: number, a: number): Point => ({ x: c.x + r * Math.sin(a), y: c.y - r * Math.cos(a) });

function visibleGenes(
  genes: GeneStore,
  ring: RingLayout,
  c: Point,
  rPx: number,
  viewport: Viewport,
): readonly PlacedGene[] {
  const range = visibleAngleRange(c, rPx, viewport, CLIP_MARGIN_PX + L1_STYLE.labelOffset + 200);
  if (!range) return genes.all(ring.repliconId);
  const L = ring.length!;
  const toBp = (a: number) => Math.min(L, Math.max(1, Math.floor((a / (Math.PI * 2)) * L) + 1));
  return genes.inArc(ring.repliconId, toBp(range.from), toBp(range.to));
}

function drawTicks(
  ctx: CanvasRenderingContext2D,
  list: readonly PlacedGene[],
  L: number,
  c: Point,
  rPx: number,
  rect: Rect,
) {
  const { tickLength, tickMinWidth } = L1_STYLE;
  for (const g of list) {
    const arc = spanArc(g.position, L);
    const r0 = g.position.strand === "+" ? rPx : rPx - tickLength;
    const r1 = r0 + tickLength;
    ctx.fillStyle = g.origin === "neighbor" ? COLORS.tickNeighbor : COLORS.tickInitial;
    ctx.strokeStyle = ctx.fillStyle;
    if ((arc.end - arc.start) * rPx < tickMinWidth) {
      // 実寸が最小幅より小さい: 中心に最小幅の短い線
      const p = polar(c, r0, arc.mid);
      const q = polar(c, r1, arc.mid);
      ctx.lineWidth = tickMinWidth;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(q.x, q.y);
      ctx.stroke();
    } else {
      // 本当の長さの帯
      const poly = clipPolygon(annularSectorOutline(c.x, c.y, r0, r1, arc.start, arc.end, rect), rect);
      if (poly.length < 3) continue;
      ctx.beginPath();
      ctx.moveTo(poly[0]!.x, poly[0]!.y);
      for (const p of poly.slice(1)) ctx.lineTo(p.x, p.y);
      ctx.closePath();
      ctx.fill();
    }
  }
}

function drawLabels(
  ctx: CanvasRenderingContext2D,
  ring: RingLayout,
  list: readonly PlacedGene[],
  c: Point,
  rPx: number,
  viewport: Viewport,
  out: DrawnLabel[],
  hoverKey: string | null,
) {
  const L = ring.length!;
  const ticks: Tick<PlacedGene>[] = list.map((g) => ({ item: g, symbol: g.symbol, angle: spanArc(g.position, L).mid }));
  const groups = groupTicks(ticks, rPx);
  if (groups.length === 0) return;
  ctx.font = L1_STYLE.labelFont;
  const boxes = groups.map((g) => ({ width: ctx.measureText(g.text).width + 6, height: L1_STYLE.labelHeight }));
  const R = rPx + L1_STYLE.labelOffset;
  const angles = layoutLabelAngles(
    groups.map((g) => g.angle),
    boxes,
    R,
  );

  ctx.textBaseline = "middle";
  groups.forEach((g, i) => {
    const a = angles[i]!;
    const anchor = polar(c, R, a);
    const right = Math.sin(a) >= 0;
    const b = boxes[i]!;
    const x = right ? anchor.x : anchor.x - b.width;
    const box = { x, y: anchor.y - b.height / 2, width: b.width, height: b.height };
    // 画面から大きく外れたラベルは描かない
    if (
      box.x > viewport.width + 50 ||
      box.x + box.width < -50 ||
      box.y > viewport.height + 50 ||
      box.y + box.height < -50
    )
      return;

    const start = polar(c, rPx + L1_STYLE.tickLength + 2, g.angle);
    const elbow = polar(c, rPx + L1_STYLE.leaderElbow, g.angle);
    ctx.strokeStyle = COLORS.leader;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(elbow.x, elbow.y);
    ctx.lineTo(anchor.x, anchor.y);
    ctx.stroke();

    const geneIds = g.members.map((m) => m.item.id);
    const key = labelKey(geneIds);
    const hovered = key === hoverKey;
    ctx.fillStyle = hovered ? COLORS.labelHover : COLORS.label;
    ctx.font = hovered ? `600 ${L1_STYLE.labelFont}` : L1_STYLE.labelFont;
    ctx.textAlign = right ? "left" : "right";
    ctx.fillText(g.text, right ? anchor.x + 3 : anchor.x - 3, anchor.y);
    out.push({
      repliconId: ring.repliconId,
      text: g.text,
      symbols: g.members.map((m) => m.symbol),
      starts: g.members.map((m) => m.item.position.start),
      geneIds,
      key,
      box,
      ringCenter: c,
    });
  });
}

function drawNoPlasmid(ctx: CanvasRenderingContext2D, ring: RingLayout, c: Point, rPx: number, notes: DrawnNote[]) {
  ctx.font = L1_STYLE.noteFont;
  ctx.fillStyle = COLORS.note;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  const y = c.y + rPx + 6;
  // 枠より大きくはみ出すときは2行にする
  if (ctx.measureText(NO_PLASMID_TEXT).width > rPx * 4) {
    ctx.fillText("この株には", c.x, y);
    ctx.fillText("プラスミドなし", c.x, y + 15);
  } else {
    ctx.fillText(NO_PLASMID_TEXT, c.x, y);
  }
  notes.push({ repliconId: ring.repliconId, text: NO_PLASMID_TEXT, x: c.x, y: y + 6 });
}

/** ラベルを見分ける値: まとめた遺伝子の id をつないだもの */
export function labelKey(geneIds: string[]): string {
  return geneIds.join("|");
}

/** 1つの細菌の L1 を描く。描いたラベルと注記を labels・notes に足す */
export function drawL1(
  ctx: CanvasRenderingContext2D,
  rings: RingLayout[],
  genes: GeneStore,
  camera: Camera,
  viewport: Viewport,
  rect: Rect,
  alpha: number,
  labels: DrawnLabel[],
  notes: DrawnNote[],
  hoverLabel: string | null = null,
): void {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  for (const ring of rings) {
    const c = worldToScreen(camera, { x: ring.cx, y: ring.cy });
    const rPx = ring.r * camera.k;
    if (!ring.present || ring.length === null) {
      drawNoPlasmid(ctx, ring, c, rPx, notes);
      continue;
    }
    const list = visibleGenes(genes, ring, c, rPx, viewport);
    drawTicks(ctx, list, ring.length, c, rPx, rect);
    drawLabels(ctx, ring, list, c, rPx, viewport, labels, hoverLabel);
  }
  ctx.restore();
}
