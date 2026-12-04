// 環の上の遺伝子を描く(DESIGN.md 4.2・4.6.2・4.6.3): 株のレベル(L1)の目盛りと引き出し線つきのラベル、
// プラスミドの枠の「この株にはプラスミドなし」。寄ると(L2)、目盛りが鎖の向きの矢印になり、
// 周辺の遺伝子(Q-13)が灰色で並ぶ。注目している遺伝子は濃い青で、両端の座標を出す。L1 の濃さ(alpha)で重ねる。

import type { GeneStore } from "../model/geneStore";
import { NEIGHBORS_SHOW_BP_PER_PX } from "../model/neighbors";
import { type Projection, projectionFor } from "../model/projection";
import type { RingLayout } from "../model/layout";
import type { PlacedGene } from "../model/types";
import { type Camera, type Point, type Viewport, worldToScreen } from "./camera";
import { groupName, groupTicks, layoutLabelAngles, type Tick } from "./labels";
import { bpPerPx } from "./scaleBar";
import { annularSectorOutline, arrowSectorOutline, CLIP_MARGIN_PX, clipPolygon, type Rect } from "./screenGeometry";
import { visibleAngleRange } from "./semantic";

export const NO_PLASMID_TEXT = "この株にはプラスミドなし";

/** L1 の寸法(画面上の px) */
export const L1_STYLE = {
  /** 目盛りの長さ(+鎖は環の外側、−鎖は内側) */
  tickLength: 8,
  /** L2: 帯の太さの上限。弧が arrowFromPx から fullBandPx まで長くなるあいだに tickLength から太くする */
  bandMax: 12,
  /** L2: 弧がこの px 以上なら、帯の先を矢じりにする(鎖の向き) */
  arrowFromPx: 20,
  fullBandPx: 100,
  /** L2: 注目している遺伝子の弧がこの px 以上なら、両端の座標を出す */
  coordsFromPx: 100,
  coordFont: "11px system-ui, sans-serif",
  /** 目盛りの最小幅 */
  tickMinWidth: 2,
  /** ラベルを置く円: 環の半径 + これ */
  labelOffset: 28,
  /** 引き出し線の折れ目: 環の半径 + これ */
  leaderElbow: 14,
  labelFont: "12px system-ui, sans-serif",
  labelHeight: 16,
  noteFont: "12px system-ui, sans-serif",
  /** プラスミドの名前を環の中に出す、環の半径の下限(px) */
  plasmidNameMinRadius: 28,
} as const;

const COLORS = {
  tickInitial: "#2563eb",
  tickNeighbor: "#9ca3af",
  /** 注目している遺伝子(L2) */
  tickFocus: "#1e3a8a",
  labelFocus: "#1e3a8a",
  /** 周辺の遺伝子だけのラベル(押せない) */
  labelNeighbor: "#6b7280",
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
  /** 押せるか(周辺の遺伝子だけのラベルは、P2 では押せない。Q-13) */
  clickable: boolean;
  /** 周辺の遺伝子だけのラベルか */
  neighborOnly: boolean;
  /** 注目している遺伝子を含むか */
  focused: boolean;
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
  const proj = projectionFor(ring);
  return genes.inArc(ring.repliconId, proj.bpAt(range.from), proj.bpAt(range.to));
}

/** 周辺の遺伝子を描くほど寄っているか(Q-13) */
export function showsNeighbors(length: number, rPx: number): boolean {
  return bpPerPx(length, rPx) <= NEIGHBORS_SHOW_BP_PER_PX;
}

/** 弧の画面上の長さ → 帯の太さ(L1 の tickLength から、L2 で bandMax まで) */
export function bandHeight(arcPx: number): number {
  const { tickLength, bandMax, arrowFromPx, fullBandPx } = L1_STYLE;
  const t = Math.min(1, Math.max(0, (arcPx - arrowFromPx) / (fullBandPx - arrowFromPx)));
  return tickLength + (bandMax - tickLength) * t;
}

function fillPoly(ctx: CanvasRenderingContext2D, outline: { x: number; y: number }[], rect: Rect) {
  const poly = clipPolygon(outline, rect);
  if (poly.length < 3) return;
  ctx.beginPath();
  ctx.moveTo(poly[0]!.x, poly[0]!.y);
  for (const p of poly.slice(1)) ctx.lineTo(p.x, p.y);
  ctx.closePath();
  ctx.fill();
}

const formatCoord = (n: number) => n.toLocaleString("en-US");

function drawTicks(
  ctx: CanvasRenderingContext2D,
  list: readonly PlacedGene[],
  proj: Projection,
  c: Point,
  rPx: number,
  rect: Rect,
  focusGeneId: string | null,
) {
  const { tickMinWidth, arrowFromPx } = L1_STYLE;
  // 注目している遺伝子は最後に描く(上に重ねる)
  const ordered = [...list.filter((g) => g.id !== focusGeneId), ...list.filter((g) => g.id === focusGeneId)];
  for (const g of ordered) {
    const arc = proj.arcOf(g.position);
    const arcPx = (arc.end - arc.start) * rPx;
    const h = bandHeight(arcPx);
    const r0 = g.position.strand === "+" ? rPx : rPx - h;
    const r1 = r0 + h;
    const focused = g.id === focusGeneId;
    ctx.fillStyle = focused ? COLORS.tickFocus : g.origin === "neighbor" ? COLORS.tickNeighbor : COLORS.tickInitial;
    ctx.strokeStyle = ctx.fillStyle;
    if (arcPx < tickMinWidth) {
      // 実寸が最小幅より小さい: 中心に最小幅の短い線
      const p = polar(c, r0, arc.mid);
      const q = polar(c, r1, arc.mid);
      ctx.lineWidth = tickMinWidth;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(q.x, q.y);
      ctx.stroke();
    } else if (arcPx >= arrowFromPx) {
      // L2: 鎖の向きの矢印(+鎖は時計回り、−鎖は反時計回りの向き)。矢じりの長さは帯の太さと同じ
      const head = Math.min(h, arcPx * 0.5) / rPx;
      const dir = g.position.strand === "+" ? 1 : -1;
      fillPoly(ctx, arrowSectorOutline(c.x, c.y, r0, r1, arc.start, arc.end, head, dir, rect), rect);
    } else {
      // 本当の長さの帯
      fillPoly(ctx, annularSectorOutline(c.x, c.y, r0, r1, arc.start, arc.end, rect), rect);
    }
    if (focused && arcPx >= L1_STYLE.coordsFromPx) drawCoords(ctx, g, arc, c, rPx);
  }
}

/** 注目している遺伝子の両端の座標(環の内側、−鎖の帯よりさらに内側) */
function drawCoords(
  ctx: CanvasRenderingContext2D,
  g: PlacedGene,
  arc: { start: number; end: number },
  c: Point,
  rPx: number,
) {
  const r = rPx - L1_STYLE.bandMax - 18;
  ctx.font = L1_STYLE.coordFont;
  ctx.fillStyle = COLORS.labelFocus;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const a = polar(c, r, arc.start);
  const b = polar(c, r, arc.end);
  ctx.fillText(formatCoord(g.position.start), a.x, a.y);
  ctx.fillText(formatCoord(g.position.end), b.x, b.y);
}

function drawLabels(
  ctx: CanvasRenderingContext2D,
  ring: RingLayout,
  list: readonly PlacedGene[],
  proj: Projection,
  c: Point,
  rPx: number,
  viewport: Viewport,
  out: DrawnLabel[],
  hoverKey: string | null,
  focusGeneId: string | null,
) {
  const ticks: Tick<PlacedGene>[] = list.map((g) => ({ item: g, symbol: g.symbol, angle: proj.arcOf(g.position).mid }));
  const groups = groupTicks(ticks, rPx).map((g) => {
    // 周辺の遺伝子と混ざったまとまりは、詳細のある遺伝子の名前を先に出す
    const detailed = g.members.filter((m) => m.item.origin !== "neighbor");
    if (detailed.length === 0 || detailed.length === g.members.length) return g;
    const rest = g.members.filter((m) => m.item.origin === "neighbor");
    return { ...g, text: groupName([...detailed, ...rest].map((m) => m.symbol)) };
  });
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

    // 引き出し線は、+鎖の帯(L2 では太くなる)の外から
    const outer = Math.max(
      L1_STYLE.tickLength,
      ...g.members.map((m) =>
        m.item.position.strand === "+"
          ? bandHeight((proj.arcOf(m.item.position).end - proj.arcOf(m.item.position).start) * rPx)
          : 0,
      ),
    );
    const start = polar(c, rPx + outer + 2, g.angle);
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
    const neighborOnly = g.members.every((m) => m.item.origin === "neighbor");
    const focused = focusGeneId !== null && geneIds.includes(focusGeneId);
    const hovered = !neighborOnly && key === hoverKey;
    ctx.fillStyle = hovered
      ? COLORS.labelHover
      : focused
        ? COLORS.labelFocus
        : neighborOnly
          ? COLORS.labelNeighbor
          : COLORS.label;
    ctx.font = hovered || focused ? `600 ${L1_STYLE.labelFont}` : L1_STYLE.labelFont;
    ctx.textAlign = right ? "left" : "right";
    ctx.fillText(g.text, right ? anchor.x + 3 : anchor.x - 3, anchor.y);
    out.push({
      repliconId: ring.repliconId,
      text: g.text,
      symbols: g.members.map((m) => m.symbol),
      starts: g.members.map((m) => m.item.position.start),
      geneIds,
      key,
      clickable: !neighborOnly,
      neighborOnly,
      focused,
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

/** プラスミドの名前と長さ(例「pSYSA」「103 kbp」。Q-18) */
export function plasmidNameLines(ring: RingLayout): [string, string] | null {
  if (ring.kind !== "plasmid" || !ring.present || ring.length === null) return null;
  const len =
    ring.length >= 10_000 ? `${Math.round(ring.length / 1000)} kbp` : `${(ring.length / 1000).toFixed(1)} kbp`;
  return [ring.name, len];
}

/** プラスミドの環の中に名前と長さを出す(環が小さすぎるときは出さない) */
function drawPlasmidName(ctx: CanvasRenderingContext2D, ring: RingLayout, c: Point, rPx: number, notes: DrawnNote[]) {
  const lines = plasmidNameLines(ring);
  if (!lines || rPx < L1_STYLE.plasmidNameMinRadius) return;
  ctx.font = L1_STYLE.noteFont;
  ctx.fillStyle = COLORS.note;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(lines[0], c.x, c.y - 8);
  ctx.fillText(lines[1], c.x, c.y + 8);
  notes.push({ repliconId: ring.repliconId, text: lines.join(" "), x: c.x, y: c.y });
}

/** ラベルを見分ける値: まとめた遺伝子の id をつないだもの */
export function labelKey(geneIds: string[]): string {
  return geneIds.join("|");
}

export interface GeneDrawOptions {
  /** マウスを乗せたラベルの key */
  hoverLabel?: string | null;
  /** 注目している遺伝子の id */
  focusGeneId?: string | null;
}

/** 1つの細菌の環の上の遺伝子を描く。描いたラベルと注記を labels・notes に足す */
export function drawGenes(
  ctx: CanvasRenderingContext2D,
  rings: RingLayout[],
  genes: GeneStore,
  camera: Camera,
  viewport: Viewport,
  rect: Rect,
  alpha: number,
  labels: DrawnLabel[],
  notes: DrawnNote[],
  options: GeneDrawOptions = {},
): void {
  const hoverLabel = options.hoverLabel ?? null;
  const focusGeneId = options.focusGeneId ?? null;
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
    drawPlasmidName(ctx, ring, c, rPx, notes);
    const proj = projectionFor(ring);
    const neighbors = showsNeighbors(ring.length, rPx);
    const list = visibleGenes(genes, ring, c, rPx, viewport).filter((g) => neighbors || g.origin !== "neighbor");
    drawTicks(ctx, list, proj, c, rPx, rect, focusGeneId);
    drawLabels(ctx, ring, list, proj, c, rPx, viewport, labels, hoverLabel, focusGeneId);
  }
  ctx.restore();
}
