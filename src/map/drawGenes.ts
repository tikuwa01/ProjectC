// 環の上の遺伝子を描く(DESIGN.md 4.2・4.6.2・4.6.3): 株のレベル(L1)の目盛りと引き出し線つきのラベル、
// プラスミドの枠の「この株にはプラスミドなし」。寄ると(L2)、目盛りが鎖の向きの矢印になり、
// 周辺の遺伝子(Q-13)が灰色で並ぶ。注目している遺伝子は濃い青で、両端の座標を出す。L1 の濃さ(alpha)で重ねる。

import { formatDistance, hitNumber, isHit, type RingHits, ringHits } from "../filter/tagFilter";
import type { GeneStore } from "../model/geneStore";
import { NEIGHBORS_SHOW_BP_PER_PX } from "../model/neighbors";
import { type Projection, projectionFor } from "../model/projection";
import type { RingLayout } from "../model/layout";
import type { Gene, PlacedGene } from "../model/types";
import { type Camera, type Point, type Viewport, worldToScreen } from "./camera";
import { type DisplayMode, labelText, truncateLabel } from "./displayName";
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
  /** 原点(座標1)の印: 環をまたぐ線の、環からの長さ(px)と、「1」を出す環の半径の下限(px) */
  originMark: 6,
  originTextMinRadius: 40,
  originFont: "10px system-ui, sans-serif",
  /** 絞り込み(F-05): 隣り合うヒットの間の距離を書く、環の内側の位置(環の半径 − これ) */
  distanceInset: 26,
  distanceFont: "11px system-ui, sans-serif",
  /** 距離を書く環の半径の下限(px) */
  distanceMinRadius: 60,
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
  origin: "#6b7280",
  distance: "#475569",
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
  /** 押せるか(P2 では周辺の遺伝子だけのラベルは押せなかった。P3 タスク3から、すべて押せる) */
  clickable: boolean;
  /** 周辺の遺伝子だけのラベルか */
  neighborOnly: boolean;
  /** 注目している遺伝子を含むか */
  focused: boolean;
  /** 「探す」で選んでいる候補を含むか(F-08) */
  active: boolean;
  /** ラベルの矩形(画面座標) */
  box: { x: number; y: number; width: number; height: number };
  /** 表示名の全文(F-06。地図の上では切っていても、読み上げ用の一覧ではこれを出す) */
  names: string[];
  /** 環の中心(画面座標) */
  ringCenter: Point;
  /** 遺伝子の目盛りの位置(環の上。画面座標) */
  tick: Point;
  /** 画面の端で短くする前の幅(太字で測る)。下見で地図をずらす量を見積もるのに使う(SPEC.md 3章) */
  fullWidth: number;
}

/** 描いた目盛り・帯(押せる場所。P3 タスク3)。角度は環の中心から、12時を 0 に時計回り */
export interface DrawnMark {
  geneId: string;
  repliconId: string;
  /** 環の中心(画面座標) */
  center: Point;
  /** 半径の範囲(px) */
  r0: number;
  r1: number;
  /** 角度の範囲(ラジアン。細い目盛りは描いた最小幅の分まで広げてある) */
  a0: number;
  a1: number;
  /** 押せるか */
  clickable: boolean;
}

export interface DrawnNote {
  /** note: 環の注記(「プラスミドなし」・プラスミドの名前)、distance: ヒットの間の距離(F-05)、origin: 原点の印 */
  kind: "note" | "distance" | "origin";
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

/**
 * その遺伝子を描くか(DESIGN.md 4.3 F-05・F-08)。決める順番:
 * 注目中(下見中を含む)はいつも → 絞り込み中(タグ・探す文字)ならヒットだけ → 周辺の遺伝子は寄ったときだけ。
 * search は探す文字に当てはまる遺伝子の id(多すぎて出さないときは空)
 */
export function shouldDraw(
  g: Gene,
  o: {
    focusGeneId: string | null;
    filter: ReadonlySet<string> | null;
    search: ReadonlySet<string> | null;
    neighbors: boolean;
  },
): boolean {
  if (g.id === o.focusGeneId) return true;
  if (o.search) return isHit(g, o.filter ?? NO_TAGS, o.search);
  if (o.filter) return isHit(g, o.filter);
  return g.origin !== "neighbor" || o.neighbors;
}
const NO_TAGS: ReadonlySet<string> = new Set();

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
  hoverGeneId: string | null,
  ringId: string,
  marks: DrawnMark[] | null,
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
    // マウスを乗せた目盛り(押せる手応え): 同じ色の縁取りで少し太くする
    if (g.id === hoverGeneId) {
      const half = Math.max(arc.end - arc.start, tickMinWidth / rPx) / 2;
      ctx.lineWidth = 2;
      ctx.beginPath();
      const outline = annularSectorOutline(
        c.x,
        c.y,
        r0 - 1,
        r1 + 1,
        arc.mid - half - 1 / rPx,
        arc.mid + half + 1 / rPx,
        rect,
      );
      if (outline.length > 0) {
        ctx.moveTo(outline[0]!.x, outline[0]!.y);
        for (const p of outline.slice(1)) ctx.lineTo(p.x, p.y);
        ctx.closePath();
        ctx.stroke();
      }
    }
    if (marks) {
      const half = Math.max(arc.end - arc.start, tickMinWidth / rPx) / 2;
      marks.push({
        geneId: g.id,
        repliconId: ringId,
        center: c,
        r0,
        r1,
        a0: arc.mid - half,
        a1: arc.mid + half,
        // 周辺の遺伝子も押せる(P3 タスク3。SPEC.md 7章)
        clickable: true,
      });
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
  numbers: ReadonlyMap<string, number> | null,
  display: DisplayMode,
  activeGeneId: string | null,
) {
  const ticks: Tick<PlacedGene>[] = list.map((g) => ({ item: g, symbol: g.symbol, angle: proj.arcOf(g.position).mid }));
  // 表示名(F-06): 地図の上では長い名前を切る。まとまりの名前も表示名で作る
  const shortName = (g: PlacedGene) => truncateLabel(labelText(g, display));
  const groups = groupTicks(ticks, rPx)
    .map((g) => {
      // 周辺の遺伝子と混ざったまとまりは、詳細のある遺伝子の名前を先に出す
      const detailed = g.members.filter((m) => m.item.origin !== "neighbor");
      const rest = g.members.filter((m) => m.item.origin === "neighbor");
      const ordered = detailed.length === 0 ? g.members : [...detailed, ...rest];
      return {
        ...g,
        text: groupName(
          ordered.map((m) => shortName(m.item)),
          display !== "protein",
        ),
      };
    })
    .map((g) => {
      // 絞り込み中(F-05): ヒットの通し番号を名前の前に付ける(まとまりは「①〜③」)
      const nums = numbers ? g.members.flatMap((m) => numbers.get(m.item.id) ?? []) : [];
      if (nums.length === 0) return g;
      const prefix =
        nums.length === 1 ? hitNumber(nums[0]!) : `${hitNumber(nums[0]!)}〜${hitNumber(nums[nums.length - 1]!)}`;
      return { ...g, text: `${prefix} ${g.text}` };
    });
  if (groups.length === 0) return;
  // 画面の端で短くする前の幅(太字のとき。下見のずらしで、ずらしたあとに名前が元の長さへ戻る分を見込む)
  ctx.font = `600 ${L1_STYLE.labelFont}`;
  const fullWidths = groups.map((g) => ctx.measureText(g.text).width + 6);
  ctx.font = L1_STYLE.labelFont;
  const R = rPx + L1_STYLE.labelOffset;
  // 画面の端に近いラベルは、はみ出さない長さまで名前を短くする(F-06。長いタンパク質名がスマートフォンで切れないように)
  for (const g of groups) {
    const ax = c.x + R * Math.sin(g.angle);
    if (ax < 0 || ax > viewport.width) continue;
    const room = Math.sin(g.angle) >= 0 ? viewport.width - ax - LABEL_EDGE_PX : ax - LABEL_EDGE_PX;
    g.text = fitLabel(ctx, g.text, room);
  }
  const boxes = groups.map((g) => ({ width: ctx.measureText(g.text).width + 6, height: L1_STYLE.labelHeight }));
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
    // 並べたあとの位置でも、画面の端からはみ出すなら、名前をもう一度短くする(幅が減るだけなので、並べ直さない)
    if (anchor.x >= 0 && anchor.x <= viewport.width) {
      const room = right ? viewport.width - anchor.x - LABEL_EDGE_PX : anchor.x - LABEL_EDGE_PX;
      const fitted = fitLabel(ctx, g.text, room);
      if (fitted !== g.text) {
        g.text = fitted;
        boxes[i] = { width: ctx.measureText(fitted).width + 6, height: L1_STYLE.labelHeight };
      }
    }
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
    // 「探す」で選んでいる候補も、マウスを乗せたときと同じ見た目(F-08)
    const active = activeGeneId !== null && geneIds.includes(activeGeneId);
    const hovered = key === hoverKey || active;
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
      names: g.members.map((m) => labelText(m.item, display)),
      starts: g.members.map((m) => m.item.position.start),
      geneIds,
      key,
      clickable: true,
      neighborOnly,
      focused,
      active,
      box,
      ringCenter: c,
      tick: polar(c, rPx, g.angle),
      fullWidth: Math.max(b.width, fullWidths[i]!),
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
  notes.push({ kind: "note", repliconId: ring.repliconId, text: NO_PLASMID_TEXT, x: c.x, y: y + 6 });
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
  notes.push({ kind: "note", repliconId: ring.repliconId, text: lines.join(" "), x: c.x, y: c.y });
}

const onScreen = (p: Point, viewport: Viewport, margin = 0) =>
  p.x >= -margin && p.x <= viewport.width + margin && p.y >= -margin && p.y <= viewport.height + margin;

/** 原点(座標1)の印: 環をまたぐ短い線と「1」(DESIGN.md 4.6.4 A-5。絞り込みに関係なくいつも出す) */
function drawOrigin(
  ctx: CanvasRenderingContext2D,
  ring: RingLayout,
  proj: Projection,
  c: Point,
  rPx: number,
  viewport: Viewport,
  notes: DrawnNote[],
) {
  const a = proj.angleOf(1);
  const p = polar(c, rPx - L1_STYLE.originMark, a);
  const q = polar(c, rPx + L1_STYLE.originMark, a);
  if (!onScreen(p, viewport, 20) && !onScreen(q, viewport, 20)) return;
  ctx.strokeStyle = COLORS.origin;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(p.x, p.y);
  ctx.lineTo(q.x, q.y);
  ctx.stroke();
  const t = polar(c, rPx - L1_STYLE.originMark - 8, a);
  if (rPx >= L1_STYLE.originTextMinRadius) {
    ctx.font = L1_STYLE.originFont;
    ctx.fillStyle = COLORS.origin;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("1", t.x, t.y);
  }
  notes.push({ kind: "origin", repliconId: ring.repliconId, text: "1", x: t.x, y: t.y });
}

/**
 * 絞り込み中(F-05): 隣り合うヒットの間の弧の真ん中に、間の長さを書く(DESIGN.md 4.6.3・4.6.4 A-4)。
 * 弧が文字より短いところと、画面の外は書かない。
 */
function drawDistances(
  ctx: CanvasRenderingContext2D,
  hits: RingHits,
  proj: Projection,
  c: Point,
  rPx: number,
  viewport: Viewport,
  notes: DrawnNote[],
) {
  if (rPx < L1_STYLE.distanceMinRadius) return;
  ctx.font = L1_STYLE.distanceFont;
  ctx.fillStyle = COLORS.distance;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const r = rPx - L1_STYLE.distanceInset;
  for (const gap of hits.gaps) {
    const from = proj.arcOf(gap.from.position);
    const to = proj.arcOf(gap.to.position);
    // 重なりは2つの遺伝子の真ん中どうしの間、そうでなければ前の終わりから次の始まりまで
    const a0 = gap.overlap ? from.mid : from.end;
    let a1 = gap.overlap ? to.mid : to.start;
    while (a1 < a0) a1 += Math.PI * 2;
    const text = gap.overlap ? "重なり" : formatDistance(gap.bp);
    const arcPx = (a1 - a0) * r;
    if (arcPx < ctx.measureText(text).width + 8) continue;
    const p = polar(c, r, (a0 + a1) / 2);
    if (!onScreen(p, viewport)) continue;
    ctx.fillText(text, p.x, p.y);
    notes.push({ kind: "distance", repliconId: hits.repliconId, text, x: p.x, y: p.y });
  }
}

/** ラベルを画面の端から離す分(px) */
const LABEL_EDGE_PX = 8;

/**
 * 幅 maxWidth に入るように、ラベルの名前の部分を「…」で短くする。
 * 頭の番号(「①」「①〜③」)と、終わりの「ほか2」「×3」は残す。名前は最低2文字残す
 */
export function fitLabel(ctx: { measureText(t: string): { width: number } }, text: string, maxWidth: number): string {
  const pad = 6;
  if (ctx.measureText(text).width + pad <= maxWidth) return text;
  // 頭の番号(①〜⑳・㉑〜㊿・(51) と「〜」)と、終わりのまとまりの印
  const head = /^[\u2460-\u2473\u3251-\u325f\u32b1-\u32bf()0-9〜]+ /u.exec(text)?.[0] ?? "";
  const tail = / (?:ほか\d+|×\d+)$/u.exec(text)?.[0] ?? "";
  const body = text.slice(head.length, text.length - tail.length);
  const chars = [...body.replace(/…$/u, "")];
  for (let n = chars.length - 1; n >= 2; n--) {
    const t = `${head}${chars.slice(0, n).join("").trimEnd()}…${tail}`;
    if (ctx.measureText(t).width + pad <= maxWidth) return t;
  }
  return `${head}${chars.slice(0, 2).join("")}…${tail}`;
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
  /** 役割タグの絞り込み(F-05)。選んだタグ。空なら絞り込みなし */
  filter?: ReadonlySet<string> | null;
  /** 表示名(F-06)。省略時は遺伝子名 */
  display?: DisplayMode;
  /** マウスを乗せた目盛りの遺伝子の id */
  hoverGene?: string | null;
  /** 描いた目盛り・帯を足す先(押せる場所) */
  marks?: DrawnMark[];
  /** 探す文字の絞り込み(F-08): 当てはまる遺伝子の id。タグと「かつ」。多すぎて出さないときは空 */
  search?: ReadonlySet<string> | null;
  /** 「探す」で選んでいる候補(マウスを乗せていなければ、乗せたときと同じ見た目にする) */
  searchActive?: string | null;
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
  const search = options.search ?? null;
  const filter = options.filter && options.filter.size > 0 ? options.filter : null;
  const display = options.display ?? "symbol";
  const hovering = !!hoverLabel || !!options.hoverGene;
  const activeGeneId = !hovering ? (options.searchActive ?? null) : null;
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
    // 絞り込み中は、周辺の遺伝子を出さず、ヒットと注目している遺伝子だけを描く(SPEC.md 4章)
    const neighbors = !filter && !search && showsNeighbors(ring.length, rPx);
    const list = visibleGenes(genes, ring, c, rPx, viewport).filter((g) =>
      shouldDraw(g, { focusGeneId, filter, search, neighbors }),
    );
    const hits =
      filter || search
        ? ringHits(ring.repliconId, ring.length, genes.all(ring.repliconId), filter ?? NO_TAGS, search)
        : null;
    const numbers = hits ? new Map(hits.hits.map((g, i) => [g.id, i + 1])) : null;
    drawOrigin(ctx, ring, proj, c, rPx, viewport, notes);
    drawTicks(
      ctx,
      list,
      proj,
      c,
      rPx,
      rect,
      focusGeneId,
      options.hoverGene ?? activeGeneId,
      ring.repliconId,
      options.marks ?? null,
    );
    drawLabels(
      ctx,
      ring,
      list,
      proj,
      c,
      rPx,
      viewport,
      labels,
      hoverLabel,
      focusGeneId,
      numbers,
      display,
      activeGeneId,
    );
    if (hits) drawDistances(ctx, hits, proj, c, rPx, viewport, notes);
  }
  ctx.restore();
}
