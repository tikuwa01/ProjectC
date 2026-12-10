// 環の上の遺伝子を描く(DESIGN.md 4.2・4.6.2・4.6.3): 株のレベル(L1)の目盛りと引き出し線つきのラベル、
// プラスミドの枠の「この株にはプラスミドなし」。寄ると(L2)、目盛りが鎖の向きの矢印になり、
// 周辺の遺伝子(Q-13)が灰色で並ぶ。注目している遺伝子は濃い青で、両端の座標を出す。L1 の濃さ(alpha)で重ねる。

import { HIT_NUMBER_LIMIT, hitMustLimit, hitNumber, isHit, ringHits } from "../filter/tagFilter";
import type { GeneStore } from "../model/geneStore";
import { NEIGHBORS_SHOW_BP_PER_PX } from "../model/neighbors";
import { type Projection, projectionFor } from "../model/projection";
import type { RingLayout } from "../model/layout";
import type { Gene, PlacedGene } from "../model/types";
import type { Camera, Point, Viewport } from "./camera";
import { type DisplayMode, labelText, truncateLabel } from "./displayName";
import {
  groupName,
  groupTicks,
  type LabelCandidateBase,
  layoutLabelAngles,
  type Obstacle,
  type Placement,
  SCREEN_EDGE_PX,
  type Tick,
} from "./labels";
import { ringBpPerPx } from "./scaleBar";
import { CLIP_MARGIN_PX, clipPolygon, type Rect } from "./screenGeometry";
import { screenTrack, type Track } from "./track";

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
} as const;

export const GENE_COLORS = {
  /** 絞り込み(タグ・探す)のヒット。P5-1b から、初期データも含めて選ばれていない遺伝子は灰色 */
  tickHit: "#2563eb",
  tickNeighbor: "#9ca3af",
  /** 訪問者の追加(F-09。初期データと見分ける。DESIGN.md 2.5) */
  tickVisitor: "#d97706",
  /** 注目している遺伝子(L2) */
  tickFocus: "#1e3a8a",
  labelFocus: "#1e3a8a",
  /** ヒットでない遺伝子のラベル(灰色。P5-1b から初期データも) */
  labelNeighbor: "#6b7280",
  leader: "#9ca3af",
  label: "#1f2937",
  /** マウスを乗せたラベル(押せる手応え。Q-16) */
  labelHover: "#1d4ed8",
  note: "#6b7280",
  origin: "#6b7280",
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
  /** 絞り込み(タグ・探す)のヒットを含むか */
  hit: boolean;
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
  /** 引き出し線(始まり → 折れ目 → ラベル。画面座標)。体に沿う環のラベルだけ(画面のテストの属性に使う) */
  leader?: Point[];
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
  /** 描いた環のトラック(画面座標。r0・r1 はその高さ、a0・a1 は位置)。ないときは center の円 */
  track?: Track;
}

export interface DrawnNote {
  /** note: 環の注記(「プラスミドなし」・プラスミドの名前)、origin: 原点の印 */
  kind: "note" | "origin";
  repliconId: string;
  text: string;
  x: number;
  y: number;
}

function visibleGenes(genes: GeneStore, ring: RingLayout, t: Track, viewport: Viewport): readonly PlacedGene[] {
  const range = t.visibleRange(viewport, CLIP_MARGIN_PX + L1_STYLE.labelOffset + 200);
  if (!range) return genes.all(ring.repliconId);
  const proj = projectionFor(ring);
  return genes.inArc(ring.repliconId, proj.bpAt(range.from), proj.bpAt(range.to));
}

/**
 * その遺伝子を描くか(DESIGN.md 4.3 F-05・F-08)。決める順番:
 * 注目中(下見中を含む)はいつも → 絞り込み中(タグ・探す文字)ならヒットだけ → ほかは寄ったときだけ
 * (P5-1b から、初期データも周辺の遺伝子と同じ。株の視点では環と原点の印だけ)。
 * filter・search は当てはまる遺伝子の id(探す文字が多すぎて出さないときは空)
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
  if (o.search || o.filter) return isHit(g, o.filter, o.search);
  return o.neighbors;
}

/** 周辺の遺伝子を描くほど寄っているか(Q-13) */
export function showsNeighbors(ring: { length: number; repliconId: string }, rPx: number): boolean {
  return ringBpPerPx(ring, rPx) <= NEIGHBORS_SHOW_BP_PER_PX;
}

/** 弧の画面上の長さ → 帯の太さ(L1 の tickLength から、L2 で bandMax まで) */
export function bandHeight(arcPx: number, rPx = Infinity): number {
  const { tickLength, bandMax, arrowFromPx, fullBandPx } = L1_STYLE;
  const t = Math.min(1, Math.max(0, (arcPx - arrowFromPx) / (fullBandPx - arrowFromPx)));
  // 小さい環(遺伝子強調モードのプラスミドなど)では、帯が環の中を埋めないように、半径の15%まで
  return Math.min(tickLength + (bandMax - tickLength) * t, Math.max(tickLength, rPx * 0.15));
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
  t: Track,
  rect: Rect,
  focusGeneId: string | null,
  hoverGeneId: string | null,
  ringId: string,
  marks: DrawnMark[] | null,
  hitIds: ReadonlySet<string> | null,
) {
  const { tickMinWidth, arrowFromPx } = L1_STYLE;
  const rPx = t.r;
  // 注目している遺伝子は最後に描く(上に重ねる)
  const ordered = [...list.filter((g) => g.id !== focusGeneId), ...list.filter((g) => g.id === focusGeneId)];
  for (const g of ordered) {
    const arc = proj.arcOf(g.position);
    const arcPx = (arc.end - arc.start) * rPx;
    const h = bandHeight(arcPx, rPx);
    const r0 = g.position.strand === "+" ? rPx : rPx - h;
    const r1 = r0 + h;
    const focused = g.id === focusGeneId;
    // 青はヒット(タグ・探す)と注目中・下見中だけ(P5-1b)。訪問者の追加の色はタスク6で決める
    ctx.fillStyle = focused
      ? GENE_COLORS.tickFocus
      : hitIds?.has(g.id)
        ? GENE_COLORS.tickHit
        : g.origin === "visitor"
          ? GENE_COLORS.tickVisitor
          : GENE_COLORS.tickNeighbor;
    ctx.strokeStyle = ctx.fillStyle;
    if (arcPx < tickMinWidth) {
      // 実寸が最小幅より小さい: 中心に最小幅の短い線
      // 目盛りは数が多いので、点のオブジェクトを作らずに計算する(性能。段階 (1) の承認時の追加)
      ctx.lineWidth = tickMinWidth;
      ctx.beginPath();
      ctx.moveTo(t.pointX(arc.mid, r0), t.pointY(arc.mid, r0));
      ctx.lineTo(t.pointX(arc.mid, r1), t.pointY(arc.mid, r1));
      ctx.stroke();
    } else if (arcPx >= arrowFromPx) {
      // L2: 鎖の向きの矢印(+鎖は時計回り、−鎖は反時計回りの向き)。矢じりの長さは帯の太さと同じ
      const head = Math.min(h, arcPx * 0.5) / rPx;
      const dir = g.position.strand === "+" ? 1 : -1;
      fillPoly(ctx, t.arrowSector(r0, r1, arc.start, arc.end, head, dir, rect), rect);
    } else {
      // 本当の長さの帯
      fillPoly(ctx, t.sector(r0, r1, arc.start, arc.end, rect), rect);
    }
    // マウスを乗せた目盛り(押せる手応え): 同じ色の縁取りで少し太くする
    if (g.id === hoverGeneId) {
      const half = Math.max(arc.end - arc.start, tickMinWidth / rPx) / 2;
      ctx.lineWidth = 2;
      ctx.beginPath();
      const outline = t.sector(r0 - 1, r1 + 1, arc.mid - half - 1 / rPx, arc.mid + half + 1 / rPx, rect);
      if (outline.length > 0) {
        ctx.moveTo(outline[0]!.x, outline[0]!.y);
        for (const p of outline.slice(1)) ctx.lineTo(p.x, p.y);
        ctx.closePath();
        ctx.stroke();
      }
    }
    if (marks) {
      const half = Math.max(arc.end - arc.start, tickMinWidth / rPx) / 2;
      const mark: DrawnMark = {
        geneId: g.id,
        repliconId: ringId,
        center: t.anchor,
        r0,
        r1,
        a0: arc.mid - half,
        a1: arc.mid + half,
        // 周辺の遺伝子も押せる(P3 タスク3。SPEC.md 7章)
        clickable: true,
      };
      // 円は center の円で足りる(印のオブジェクトを今までと同じ形に保つ。毎コマ数千個作るので、性能)
      if (t.kind !== "circle") mark.track = t;
      marks.push(mark);
    }
    if (focused && arcPx >= L1_STYLE.coordsFromPx) drawCoords(ctx, g, arc, t);
  }
}

/** 注目している遺伝子の両端の座標(環の内側、−鎖の帯よりさらに内側) */
function drawCoords(ctx: CanvasRenderingContext2D, g: PlacedGene, arc: { start: number; end: number }, t: Track) {
  const r = t.r - L1_STYLE.bandMax - 18;
  ctx.font = L1_STYLE.coordFont;
  ctx.fillStyle = GENE_COLORS.labelFocus;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const a = t.point(arc.start, r);
  const b = t.point(arc.end, r);
  ctx.fillText(formatCoord(g.position.start), a.x, a.y);
  ctx.fillText(formatCoord(g.position.end), b.x, b.y);
}

/** ラベルを外へ離して試す量(px。DESIGN.md 4.4 の第2段) */
export const LABEL_OFFSETS_PX = [0, 12, 24, 36, 48, 60] as const;

/**
 * ラベルの大事さ(DESIGN.md 4.4。2026-12-07 ユーザーが決定)。大きいほど先に場所を取り、hit 以上は置けなくても出す
 * (ただしヒットは、今見ている株のヒットが hitMustLimit 以下のときだけ。重ねて出すときも、画面の外・部品・注記の
 * 文字にかかる形は採らない。P5-1b)。
 * 遺伝子の種類(初期データ・周辺・訪問者)では特別扱いしない(初期データを少し先にする決まりは P5-1b でやめた)
 */
export const LABEL_PRIORITY = { unnamed: 1, named: 2, favorite: 3, hit: 4, active: 5, focused: 6 } as const;

/** 遺伝子名があるか(名前のない遺伝子は、遺伝子名の代わりに遺伝子の番号が入っている) */
export function hasGeneName(g: Gene): boolean {
  return g.symbol !== "" && g.symbol !== g.locusTag;
}

/** 置き方の1つ: 描く文字と、ラベルの円の上の点(右半分は左寄せ、左半分は右寄せ) */
export interface GeneLabelPlacement {
  text: string;
  anchor: Point;
  right: boolean;
  /**
   * 体に沿う環で、外向きの法線がほぼ上下の所: ラベルを anchor の真上(1)・真下(-1)に中央寄せで置く
   * (docs/DESIGN.md 2.6。円の環では使わない)
   */
  vert?: 1 | -1;
}

/** 体に沿う環で中央寄せにする所: 外向きの法線の |sin| がこれ未満(ほぼ上下) */
export const CENTERED_LABEL_SIN = 0.5;

/** 遺伝子のラベルの候補(第1段の結果。第2段 resolveLabels で置き方を選び、drawGeneLabel で描く) */
export interface GeneLabelCandidate extends LabelCandidateBase<GeneLabelPlacement> {
  kind: "gene";
  alpha: number;
  hovered: boolean;
  /** 引き出し線の始まり(+鎖の帯の外)と折れ目 */
  leaderStart: Point;
  elbow: Point;
  /** 置いたときの DrawnLabel(text と box と fullWidth は置き方で決まる) */
  label: Omit<DrawnLabel, "text" | "box" | "fullWidth"> & { fullWidth: number };
}

/**
 * 名前を短くした形の一覧(全文から、名前を1文字ずつ減らして最低2文字まで)。
 * 頭の番号(環の名前つきを含む)と、終わりの「ほか<n>」「×<n>」は残す(fitLabel と同じ決まり)
 */
export function labelVariants(text: string, ringName?: string): string[] {
  const { head, body, tail } = splitLabel(text, ringName);
  const chars = [...body.replace(/…$/u, "")];
  const out = [text];
  for (let n = chars.length - 1; n >= 2; n--) out.push(`${head}${chars.slice(0, n).join("").trimEnd()}…${tail}`);
  return out;
}

function splitLabel(text: string, ringName?: string): { head: string; body: string; tail: string } {
  // 頭の番号(①〜⑳・㉑〜㊿・(51) と「〜」。環の名前つきならその名前も)と、終わりのまとまりの印
  const nameHead = ringName && text.startsWith(`${ringName} `) ? `${ringName} ` : "";
  const numHead = /^[\u2460-\u2473\u3251-\u325f\u32b1-\u32bf()0-9〜]+ /u.exec(text.slice(nameHead.length))?.[0] ?? "";
  const head = numHead ? nameHead + numHead : "";
  const tail = / (?:ほか\d+|×\d+)$/u.exec(text)?.[0] ?? "";
  return { head, body: text.slice(head.length, text.length - tail.length), tail };
}

/** 環のラベルの候補を作る(第1段: 環ごとに角度を決める。描かない) */
function labelCandidates(
  ctx: CanvasRenderingContext2D,
  ring: RingLayout,
  list: readonly PlacedGene[],
  proj: Projection,
  t: Track,
  viewport: Viewport,
  out: GeneLabelCandidate[],
  alpha: number,
  hoverKey: string | null,
  focusGeneId: string | null,
  numbers: ReadonlyMap<string, number> | null,
  display: DisplayMode,
  activeGeneId: string | null,
  hitIds: ReadonlySet<string> | null,
  hitsMust: boolean,
  favIds: ReadonlySet<string> | null = null,
) {
  const c = t.anchor;
  const rPx = t.r;
  const ticks: Tick<PlacedGene>[] = list.map((g) => ({ item: g, symbol: g.symbol, angle: proj.arcOf(g.position).mid }));
  // 表示名(F-06): 地図の上では長い名前を切る。まとまりの名前も表示名で作る
  const shortName = (g: PlacedGene) => truncateLabel(labelText(g, display));
  const groups = groupTicks(ticks, rPx)
    .map((g) => {
      // ヒットとそうでない遺伝子が混ざったまとまりは、ヒットの名前を先に出す
      const isHitGene = (id: string) => hitIds?.has(id) ?? false;
      const hits = g.members.filter((m) => isHitGene(m.item.id));
      const rest = g.members.filter((m) => !isHitGene(m.item.id));
      const ordered = hits.length === 0 ? g.members : [...hits, ...rest];
      return {
        ...g,
        text: groupName(
          ordered.map((m) => shortName(m.item)),
          display !== "protein",
        ),
        hit: hits.length > 0,
      };
    })
    .map((g) => {
      // 絞り込み中(F-05): ヒットの通し番号を名前の前に付ける(まとまりは「①〜③」)
      const nums = numbers ? g.members.flatMap((m) => numbers.get(m.item.id) ?? []) : [];
      if (nums.length === 0) return g;
      return { ...g, text: `${hitPrefix(ring, nums)} ${g.text}` };
    });
  if (groups.length === 0) return;
  // 番号の前の環の名前(染色体以外)。短くするときも残す
  const headName = ring.kind === "chromosome" ? undefined : ring.name;
  // 画面の端で短くする前の幅(太字のとき。下見のずらしで、ずらしたあとに名前が元の長さへ戻る分を見込む)
  ctx.font = `600 ${L1_STYLE.labelFont}`;
  const fullWidths = groups.map((g) => ctx.measureText(g.text).width + 6);
  ctx.font = L1_STYLE.labelFont;
  const R = rPx + L1_STYLE.labelOffset;
  // 画面の端に近いラベルは、はみ出さない長さまで名前を短くしてから並べる(F-06)
  for (const g of groups) {
    const ax = t.pointX(g.angle, R);
    if (ax < 0 || ax > viewport.width) continue;
    // 左右は線の外向きの法線で決める(円では角度そのもの)
    const room = Math.sin(t.normalAngle(g.angle)) >= 0 ? viewport.width - ax - SCREEN_EDGE_PX : ax - SCREEN_EDGE_PX;
    g.text = fitLabel(ctx, g.text, room, headName);
  }
  const boxes = groups.map((g) => ({ width: ctx.measureText(g.text).width + 6, height: L1_STYLE.labelHeight }));
  const angles = layoutLabelAngles(
    groups.map((g) => g.angle),
    boxes,
    R,
    t.kind === "circle" ? undefined : (a) => t.normalAngle(a),
  );
  // 同じ大事さでは、画面の中心に近い環から(環の縁までの距離。体に沿う環は線までの距離)
  const center = { x: viewport.width / 2, y: viewport.height / 2 };
  const ringDist =
    t.kind === "circle"
      ? Math.max(0, Math.hypot(c.x - center.x, c.y - center.y) - rPx)
      : Math.abs(t.nearest(center).h - rPx);
  const h = L1_STYLE.labelHeight;

  groups.forEach((g, i) => {
    const a = angles[i]!;
    const right = Math.sin(t.normalAngle(a)) >= 0;
    // 引き出し線は、+鎖の帯(L2 では太くなる)の外から
    const outer = Math.max(
      L1_STYLE.tickLength,
      ...g.members.map((m) =>
        m.item.position.strand === "+"
          ? bandHeight((proj.arcOf(m.item.position).end - proj.arcOf(m.item.position).start) * rPx, rPx)
          : 0,
      ),
    );
    const leaderStart = t.point(g.angle, rPx + outer + 2);
    const elbow = t.point(g.angle, rPx + L1_STYLE.leaderElbow);
    const na = t.normalAngle(a);
    const vert: 1 | -1 | null =
      t.kind !== "circle" && Math.abs(Math.sin(na)) < CENTERED_LABEL_SIN ? (Math.cos(na) > 0 ? 1 : -1) : null;
    /** 寄せ方: side = 法線の側へ(今まで)、flip = 反対の側へ、center = 真上・真下に中央寄せ */
    type Align = "side" | "flip" | "center";
    const align0: Align = vert !== null ? "center" : "side";
    const boxAt = (text: string, width: number, off: number, align: Align = align0): Placement<GeneLabelPlacement> => {
      const anchor = t.point(a, R + off);
      if (align === "center") {
        const v = vert ?? (Math.cos(na) > 0 ? 1 : -1);
        return {
          box: { x: anchor.x - width / 2, y: v === 1 ? anchor.y - h : anchor.y, width, height: h },
          value: { text, anchor, right, vert: v },
          anchor,
        };
      }
      const r = align === "flip" ? !right : right;
      return {
        box: { x: r ? anchor.x : anchor.x - width, y: anchor.y - h / 2, width, height: h },
        value: { text, anchor, right: r },
        // 引き出し線(折れ目 → ラベル)も重なりの判定に入れる(SPEC.md 4章、2026-12-08)
        anchor,
      };
    };
    const first = boxAt(g.text, boxes[i]!.width, 0).box;
    // 画面から大きく外れたラベルは候補にしない
    if (
      first.x > viewport.width + 50 ||
      first.x + first.width < -50 ||
      first.y > viewport.height + 50 ||
      first.y + first.height < -50
    )
      return;
    // 第2段で試す置き方
    const options: Placement<GeneLabelPlacement>[] = [];
    // 段(tier): まず名前のまま外へ離していき(段 0〜5)、それでもだめなら短くした名前で同じように(段 6〜11)。
    // 短くした形は、同じ段の中で長い順(DESIGN.md 4.4)
    const [full, ...shorter] = labelVariants(g.text, headName).map((text) => ({
      text,
      width: ctx.measureText(text).width + 6,
    }));
    LABEL_OFFSETS_PX.forEach((off, k) => options.push({ ...boxAt(full!.text, full!.width, off), tier: k }));
    LABEL_OFFSETS_PX.forEach((off, k) => {
      for (const v of shorter) options.push({ ...boxAt(v.text, v.width, off), tier: LABEL_OFFSETS_PX.length + k });
    });
    // 体に沿う環だけ: それでも置けなければ、最後に寄せ方を変えて試す(プラスミドの円や画面の部品が法線の側をふさぐ所。
    // 段階 (2)。円の環は今までのまま)
    if (t.kind !== "circle") {
      const others = (["side", "flip", "center"] as const).filter((al) => al !== align0);
      const base = LABEL_OFFSETS_PX.length * 2;
      LABEL_OFFSETS_PX.forEach((off, k) => {
        for (const v of [full!, ...shorter])
          for (const al of others) options.push({ ...boxAt(v.text, v.width, off, al), tier: base + k });
      });
    }

    const geneIds = g.members.map((m) => m.item.id);
    const key = labelKey(geneIds);
    const neighborOnly = g.members.every((m) => m.item.origin === "neighbor");
    const focused = focusGeneId !== null && geneIds.includes(focusGeneId);
    // 「探す」で選んでいる候補も、マウスを乗せたときと同じ見た目(F-08)
    const active = activeGeneId !== null && geneIds.includes(activeGeneId);
    const priority = focused
      ? LABEL_PRIORITY.focused
      : active
        ? LABEL_PRIORITY.active
        : g.hit
          ? LABEL_PRIORITY.hit
          : favIds && g.members.some((m) => favIds.has(m.item.id))
            ? LABEL_PRIORITY.favorite
            : g.members.some((m) => hasGeneName(m.item))
              ? LABEL_PRIORITY.named
              : LABEL_PRIORITY.unnamed;
    out.push({
      kind: "gene",
      priority,
      order: Math.round(ringDist) * 10_000 + i,
      must: priority > LABEL_PRIORITY.hit || (priority === LABEL_PRIORITY.hit && hitsMust),
      fallback: priority > LABEL_PRIORITY.hit ? "force" : "clear",
      options,
      alpha,
      hovered: key === hoverKey || active,
      leaderStart,
      elbow,
      ...(t.kind === "circle" ? {} : { noLineCross: true }),
      label: {
        repliconId: ring.repliconId,
        symbols: g.members.map((m) => m.symbol),
        names: g.members.map((m) => labelText(m.item, display)),
        starts: g.members.map((m) => m.item.position.start),
        geneIds,
        key,
        clickable: true,
        neighborOnly,
        hit: g.hit,
        focused,
        active,
        ringCenter: c,
        tick: t.point(g.angle, rPx),
        fullWidth: Math.max(boxes[i]!.width, fullWidths[i]!),
      },
    });
  });
}

/** 置き方を選んだ遺伝子のラベルを描く(引き出し線と名前)。描いたラベルを返す */
export function drawGeneLabel(
  ctx: CanvasRenderingContext2D,
  cand: GeneLabelCandidate,
  placed: Placement<GeneLabelPlacement>,
): DrawnLabel {
  const { text, anchor, right, vert } = placed.value;
  ctx.save();
  ctx.globalAlpha = cand.alpha;
  ctx.strokeStyle = GENE_COLORS.leader;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cand.leaderStart.x, cand.leaderStart.y);
  ctx.lineTo(cand.elbow.x, cand.elbow.y);
  ctx.lineTo(anchor.x, anchor.y);
  ctx.stroke();
  // ラベルの色: ヒットは濃く、ほかは灰色(P5-1b から初期データも)
  const { focused, hit } = cand.label;
  ctx.fillStyle = cand.hovered
    ? GENE_COLORS.labelHover
    : focused
      ? GENE_COLORS.labelFocus
      : hit
        ? GENE_COLORS.label
        : GENE_COLORS.labelNeighbor;
  ctx.font = cand.hovered || focused ? `600 ${L1_STYLE.labelFont}` : L1_STYLE.labelFont;
  ctx.textBaseline = "middle";
  if (vert) {
    ctx.textAlign = "center";
    ctx.fillText(text, anchor.x, anchor.y - (vert * L1_STYLE.labelHeight) / 2);
  } else {
    ctx.textAlign = right ? "left" : "right";
    ctx.fillText(text, right ? anchor.x + 3 : anchor.x - 3, anchor.y);
  }
  ctx.restore();
  return {
    ...cand.label,
    text,
    box: placed.box,
    fullWidth: Math.max(cand.label.fullWidth, placed.box.width),
    ...(cand.noLineCross ? { leader: [cand.leaderStart, cand.elbow, anchor] } : {}),
  };
}

function drawNoPlasmid(
  ctx: CanvasRenderingContext2D,
  ring: RingLayout,
  t: Track,
  notes: DrawnNote[],
  obstacles: Obstacle[],
) {
  const c = t.anchor;
  const rPx = t.r;
  ctx.font = L1_STYLE.noteFont;
  ctx.fillStyle = GENE_COLORS.note;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  const y = c.y + rPx + 6;
  // 枠より大きくはみ出すときは2行にする
  const full = ctx.measureText(NO_PLASMID_TEXT).width;
  if (full > rPx * 4) {
    ctx.fillText("この株には", c.x, y);
    ctx.fillText("プラスミドなし", c.x, y + 15);
    const w = ctx.measureText("プラスミドなし").width;
    obstacles.push({ kind: "rect", x: c.x - w / 2, y, width: w, height: 30 });
  } else {
    ctx.fillText(NO_PLASMID_TEXT, c.x, y);
    obstacles.push({ kind: "rect", x: c.x - full / 2, y, width: full, height: 15 });
  }
  // 点線の枠
  obstacles.push(t.obstacle(Math.max(0, rPx - 2), rPx + 2));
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
function drawPlasmidName(
  ctx: CanvasRenderingContext2D,
  ring: RingLayout,
  t: Track,
  notes: DrawnNote[],
  obstacles: Obstacle[],
) {
  const c = t.anchor;
  const rPx = t.r;
  const lines = plasmidNameLines(ring);
  if (!lines || rPx < L1_STYLE.plasmidNameMinRadius) return;
  ctx.font = L1_STYLE.noteFont;
  const w = Math.max(ctx.measureText(lines[0]).width, ctx.measureText(lines[1]).width);
  obstacles.push({ kind: "rect", x: c.x - w / 2, y: c.y - 16, width: w, height: 32 });
  ctx.fillStyle = GENE_COLORS.note;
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
  t: Track,
  viewport: Viewport,
  notes: DrawnNote[],
  obstacles: Obstacle[],
) {
  const rPx = t.r;
  const a = proj.angleOf(1);
  const p = t.point(a, rPx - L1_STYLE.originMark);
  const q = t.point(a, rPx + L1_STYLE.originMark);
  if (!onScreen(p, viewport, 20) && !onScreen(q, viewport, 20)) return;
  ctx.strokeStyle = GENE_COLORS.origin;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(p.x, p.y);
  ctx.lineTo(q.x, q.y);
  ctx.stroke();
  const o = t.point(a, rPx - L1_STYLE.originMark - 8);
  if (rPx >= L1_STYLE.originTextMinRadius) {
    ctx.font = L1_STYLE.originFont;
    ctx.fillStyle = GENE_COLORS.origin;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("1", o.x, o.y);
    obstacles.push({ kind: "rect", x: o.x - 5, y: o.y - 7, width: 10, height: 14 });
  }
  notes.push({ kind: "origin", repliconId: ring.repliconId, text: "1", x: o.x, y: o.y });
}

/**
 * 絞り込み中のヒットの番号の頭(F-05・F-08)。染色体以外の環は、番号の前に環の名前を付ける(例「pSYSA ①」。
 * 環ごとに番号を振り直すので、どの環の①かが分かるように。SPEC.md 4章)。nums は並び順
 */
export function hitPrefix(ring: { kind: string; name: string }, nums: readonly number[]): string {
  const n = nums.length === 1 ? hitNumber(nums[0]!) : `${hitNumber(nums[0]!)}〜${hitNumber(nums[nums.length - 1]!)}`;
  return ring.kind === "chromosome" ? n : `${ring.name} ${n}`;
}

/**
 * 幅 maxWidth に入るように、ラベルの名前の部分を「…」で短くする。
 * 頭の番号(「①」「①〜③」、環の名前つきなら「pSYSA ①」)と、終わりの「ほか2」「×3」は残す。名前は最低2文字残す
 */
export function fitLabel(
  ctx: { measureText(t: string): { width: number } },
  text: string,
  maxWidth: number,
  ringName?: string,
): string {
  const pad = 6;
  if (ctx.measureText(text).width + pad <= maxWidth) return text;
  const { head, body, tail } = splitLabel(text, ringName);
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
  /** 役割タグの絞り込み(F-05): 選んだタグに当てはまる遺伝子の id。null なら絞り込みなし */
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
  /**
   * お気に入りの遺伝子の id(F-11)。絞り込みがないときは、寄っていなくても目盛りと名前を出す(大事さは favorite)。
   * 星は drawScene が描く
   */
  favorites?: ReadonlySet<string> | null;
}

/**
 * 1つの細菌の環の上の遺伝子を描く(目盛り・注記)。ラベルは描かずに候補を labels に足し、
 * 注記・環はラベルの障害物として obstacles に足す(ラベルは drawScene がまとめて置いて描く)
 */
export function drawGenes(
  ctx: CanvasRenderingContext2D,
  rings: RingLayout[],
  genes: GeneStore,
  camera: Camera,
  viewport: Viewport,
  rect: Rect,
  alpha: number,
  labels: GeneLabelCandidate[],
  notes: DrawnNote[],
  obstacles: Obstacle[],
  options: GeneDrawOptions = {},
): void {
  const hoverLabel = options.hoverLabel ?? null;
  const focusGeneId = options.focusGeneId ?? null;
  const search = options.search ?? null;
  const filter = options.filter ?? null;
  const display = options.display ?? "symbol";
  const favs = options.favorites && options.favorites.size > 0 ? options.favorites : null;
  const hovering = !!hoverLabel || !!options.hoverGene;
  const activeGeneId = !hovering ? (options.searchActive ?? null) : null;
  if (alpha <= 0) return;
  // この株(rings)のヒット。50個以下なら番号を付け、重ねて出す上限(画面の大きさで変わる)以下なら名前を重なっても出す(P5-1b)
  const ringHitsOf = new Map<string, ReturnType<typeof ringHits>>();
  if (filter || search)
    for (const r of rings)
      if (r.present && r.length !== null)
        ringHitsOf.set(r.repliconId, ringHits(r.repliconId, r.length, genes.all(r.repliconId), filter, search));
  const hitTotal = [...ringHitsOf.values()].reduce((n, h) => n + h.hits.length, 0);
  const hitsNumbered = hitTotal <= HIT_NUMBER_LIMIT;
  const hitsMust = hitTotal <= hitMustLimit(viewport);
  ctx.save();
  ctx.globalAlpha = alpha;
  for (const ring of rings) {
    const t = screenTrack(ring, camera);
    const rPx = t.r;
    if (!ring.present || ring.length === null) {
      drawNoPlasmid(ctx, ring, t, notes, obstacles);
      continue;
    }
    drawPlasmidName(ctx, ring, t, notes, obstacles);
    // 環の線と目盛り(L2 の帯の太さまで)。プラスミドの環は円盤ごと(ほかの環のラベルが中に入らないように)
    obstacles.push(
      t.obstacle(ring.kind === "chromosome" ? Math.max(0, rPx - L1_STYLE.bandMax) : 0, rPx + L1_STYLE.bandMax),
    );
    const proj = projectionFor(ring);
    // 絞り込み中は、周辺の遺伝子を出さず、ヒットと注目している遺伝子だけを描く(SPEC.md 4章)
    const neighbors = !filter && !search && showsNeighbors({ length: ring.length, repliconId: ring.repliconId }, rPx);
    // 遺伝子強調モード(F-10): 周辺の遺伝子は、遺伝子と同じ倍率に近い所だけ(強く縮めた区間の中は詰まりすぎる)
    // (絞り込み中はヒットと注目中だけなので、どれも描く)
    // お気に入り(F-11): 絞り込みがなければ、寄っていなくても描く
    const favShown = favs && !filter && !search ? favs : null;
    const list = visibleGenes(genes, ring, t, viewport).filter(
      (g) =>
        favShown?.has(g.id) ||
        (shouldDraw(g, { focusGeneId, filter, search, neighbors }) &&
          (filter || search || g.id === focusGeneId || !g.position || proj.magnifiedAt(g.position.start))),
    );
    const hits = ringHitsOf.get(ring.repliconId) ?? null;
    const hitIds = hits ? new Set(hits.hits.map((g) => g.id)) : null;
    const numbers = hits && hitsNumbered ? new Map(hits.hits.map((g, i) => [g.id, i + 1])) : null;
    drawOrigin(ctx, ring, proj, t, viewport, notes, obstacles);
    drawTicks(
      ctx,
      list,
      proj,
      t,
      rect,
      focusGeneId,
      options.hoverGene ?? activeGeneId,
      ring.repliconId,
      options.marks ?? null,
      hitIds,
    );
    labelCandidates(
      ctx,
      ring,
      list,
      proj,
      t,
      viewport,
      labels,
      alpha,
      hoverLabel,
      focusGeneId,
      numbers,
      display,
      activeGeneId,
      hitIds,
      hitsMust,
      favShown,
    );
  }
  ctx.restore();
}

/** お気に入りの星(F-11)の色 */
export const FAVORITE_COLORS = { fill: "#f59e0b", stroke: "#92400e", badgeFill: "#fffbeb" } as const;

/** 五角の星を描く(中心 x,y、外の半径 r) */
export function drawStar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 === 0 ? r : r * 0.45;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const px = x + rr * Math.cos(a);
    const py = y + rr * Math.sin(a);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = FAVORITE_COLORS.fill;
  ctx.fill();
  ctx.strokeStyle = FAVORITE_COLORS.stroke;
  ctx.lineWidth = 1;
  ctx.stroke();
}
