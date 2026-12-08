// 注目点ごとの「既定の視点」(カメラ)。DESIGN.md 4.3・4.6.1。画面を使わない純粋な関数。

import { spanLength, TAU } from "../model/geometry";
import { worldTrack } from "../map/track";
import { projectionFor } from "../model/projection";
import type { BacteriumLayout, Box, RingLayout } from "../model/layout";
import type { Position } from "../model/types";
import { type Camera, fitBounds, type Viewport } from "../map/camera";

export const VIEW = {
  /** 一覧の余白(px) */
  listPadding: 32,
  /** 株の視点: 環のまわりに残す余白(ラベルのため)。画面の短い辺 × ratio を min〜max に収める */
  strainPaddingRatio: 0.2,
  strainPaddingMin: 24,
  strainPaddingMax: 90,
  /** 遺伝子の視点: 窓は遺伝子の長さ × factor(最小 minBp)。DESIGN.md 4.6.1 */
  geneWindowFactor: 3,
  geneWindowMinBp: 3000,
  /** 遺伝子の視点: 窓の弧を収める、画面の短い辺の余白(px) */
  genePadding: 24,
  /** まとまりのラベルを押したとき: 隣どうしの目盛りの間をこの px 以上にする(GROUP_GAP_PX の2倍) */
  groupSplitPx: 16,
} as const;

export function viewForList(world: Box, viewport: Viewport, avoid: readonly Box[] = []): Camera {
  const cam = fitBounds(world, viewport, VIEW.listPadding);
  // 画面の上の部品(左上のボタンなど)に、一覧(体と余白)がかかるときだけ、その部品の下に収める。
  // かからない画面(パソコンなど)では今までどおり画面の真ん中に置く(P5-1、スマートフォン横で「探す」が体にかかった)
  const pad = VIEW.listPadding;
  const screen = {
    x: cam.x + world.x * cam.k - pad,
    y: cam.y + world.y * cam.k - pad,
    width: world.width * cam.k + pad * 2,
    height: world.height * cam.k + pad * 2,
  };
  const hits = avoid.filter(
    (r) =>
      r.y < viewport.height / 2 &&
      r.x < screen.x + screen.width &&
      screen.x < r.x + r.width &&
      r.y < screen.y + screen.height &&
      screen.y < r.y + r.height,
  );
  if (hits.length === 0) return cam;
  const top = Math.max(...hits.map((r) => r.y + r.height));
  const area = freeArea(viewport, { top });
  const fit = fitBounds(world, area, pad);
  return { k: fit.k, x: fit.x + area.left, y: fit.y + area.top };
}

/** 株の環すべて(プラスミドの枠を含む)を囲む箱 */
export function ringsBounds(rings: RingLayout[]): Box {
  // 円は中心 ± 半径(今までと同じ式)。体に沿う閉曲線はトラックの囲む箱
  const boxes = rings.map((r) => (r.path ? worldTrack(r).bounds() : null));
  const minX = Math.min(...rings.map((r, i) => (boxes[i] ? boxes[i].x : r.cx - r.r)));
  const maxX = Math.max(...rings.map((r, i) => (boxes[i] ? boxes[i].x + boxes[i].width : r.cx + r.r)));
  const minY = Math.min(...rings.map((r, i) => (boxes[i] ? boxes[i].y : r.cy - r.r)));
  const maxY = Math.max(...rings.map((r, i) => (boxes[i] ? boxes[i].y + boxes[i].height : r.cy + r.r)));
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

export function strainPadding(viewport: Viewport): number {
  const p = Math.min(viewport.width, viewport.height) * VIEW.strainPaddingRatio;
  return Math.min(VIEW.strainPaddingMax, Math.max(VIEW.strainPaddingMin, p));
}

/**
 * 画面のうち、詳細パネル(右・下)やタグの一覧(左・下)が覆う分(px)。
 * 寄るときは、残りの部分(見える範囲)に収める。書いていない辺は 0
 */
export interface Insets {
  left?: number;
  top?: number;
  right?: number;
  bottom?: number;
}

export const NO_INSETS: Insets = {};

/** 覆われていない部分(見える範囲)の左上・大きさ・中心 */
export function freeArea(viewport: Viewport, insets: Insets) {
  const left = insets.left ?? 0;
  const top = insets.top ?? 0;
  const width = Math.max(1, viewport.width - left - (insets.right ?? 0));
  const height = Math.max(1, viewport.height - top - (insets.bottom ?? 0));
  return { left, top, width, height, cx: left + width / 2, cy: top + height / 2 };
}

/** 株の視点: 環とラベルの余白が、見える範囲に収まる(余白は見える範囲の短い辺から決める) */
export function viewForStrain(b: BacteriumLayout, viewport: Viewport, insets: Insets = NO_INSETS): Camera {
  const area = freeArea(viewport, insets);
  const cam = fitBounds(ringsBounds(b.rings), area, strainPadding(area));
  return { k: cam.k, x: cam.x + area.left, y: cam.y + area.top };
}

/** 角度 midAngle を画面(覆われていない部分)の中心に置き、角度 arcAngle の弧が短い辺に収まる倍率 */
function viewForArc(ring: RingLayout, midAngle: number, arcAngle: number, viewport: Viewport, insets: Insets): Camera {
  const area = freeArea(viewport, insets);
  const target = Math.max(1, Math.min(area.width, area.height) - VIEW.genePadding * 2);
  // 弧の長さ = 角度 × トラックの r(円は半径)
  const k = target / (arcAngle * worldTrack(ring).r);
  return centerOn(ring, midAngle, k, area);
}

function centerOn(ring: RingLayout, angle: number, k: number, area: { cx: number; cy: number }): Camera {
  const t = worldTrack(ring);
  const p = t.point(angle, t.r);
  return { k, x: area.cx - p.x * k, y: area.cy - p.y * k };
}

/** 遺伝子の窓(DESIGN.md 4.6.1): 遺伝子の長さの3倍、最小 3 kbp。環の長さは超えない */
export function geneWindowBp(position: Position, length: number): number {
  const bp = Math.max(spanLength(position, length) * VIEW.geneWindowFactor, VIEW.geneWindowMinBp);
  return Math.min(bp, length);
}

/** 遺伝子の視点: 窓の弧が画面の短い辺に収まり、遺伝子の中心が画面の中心(パネルが覆う分を除く) */
export function viewForGene(
  ring: RingLayout,
  position: Position,
  viewport: Viewport,
  insets: Insets = NO_INSETS,
): Camera {
  const proj = projectionFor(ring);
  const window = geneWindowBp(position, proj.length);
  return viewForArc(ring, proj.arcOf(position).mid, proj.angleForBp(window), viewport, insets);
}

/**
 * まとまりのラベル(「lac ×3」)を押したとき: まとまりの範囲が画面に収まり、
 * 隣どうしの目盛りの間が groupSplitPx 以上になる(=まとまりが分かれる)視点。
 * positions は並び順(start の順。原点をまたぐまとまりも、環をまわる順)。
 */
export function viewForGroup(ring: RingLayout, positions: Position[], viewport: Viewport): Camera {
  const proj = projectionFor(ring);
  const mids = positions.map((p) => proj.arcOf(p).mid);
  // 最初の中心から時計回りに測った角度(原点をまたいでも連続にする)
  const rel = mids.map((m) => (((m - mids[0]!) % TAU) + TAU) % TAU);
  let minGap = Infinity;
  for (let i = 1; i < rel.length; i++) minGap = Math.min(minGap, rel[i]! - rel[i - 1]!);
  const first = proj.arcOf(positions[0]!).start;
  const last = proj.arcOf(positions[positions.length - 1]!).end;
  const spanAngle = (((last - first) % TAU) + TAU) % TAU || TAU;
  const mid = (first + spanAngle / 2) % TAU;
  const area = freeArea(viewport, NO_INSETS);
  const cam = viewForArc(
    ring,
    mid,
    Math.max(spanAngle * 1.5, proj.angleForBp(VIEW.geneWindowMinBp)),
    viewport,
    NO_INSETS,
  );
  // 目盛りの間が足りなければ、さらに寄る(まとまりの中心を画面の中心に保つ)
  if (Number.isFinite(minGap) && minGap > 0) {
    const gapPx = minGap * worldTrack(ring).r * cam.k;
    if (gapPx < VIEW.groupSplitPx) {
      return centerOn(ring, mid, (cam.k * VIEW.groupSplitPx) / gapPx, area);
    }
  }
  return cam;
}

/** ヒットに合わせる視点(DESIGN.md 4.6.5)の決まりの値 */
export const HITS_VIEW = {
  /** 最小の弧がこれを超えたら、寄らずに株の視点にする */
  maxArc: (TAU * 120) / 360,
  /** 弧の両端に足す余白(弧の長さに対する割合) */
  arcPaddingRatio: 0.1,
} as const;

/**
 * 1本の環のヒットに合わせる視点(F-05、DESIGN.md 4.6.5)。
 * ヒットがすべて収まる最小の弧(いちばん長い間を除いた残り。原点をまたぐこともある)へ寄る。
 * ヒットが1個なら遺伝子の視点と同じ。弧が大きすぎるときと、ヒットがないときは null(呼ぶ側で株の視点にする)。
 * hits は並び順(start の順)。
 */
export function viewForHits(
  ring: RingLayout,
  hits: readonly Position[],
  viewport: Viewport,
  insets: Insets = NO_INSETS,
): Camera | null {
  if (hits.length === 0) return null;
  if (hits.length === 1) return viewForGene(ring, hits[0]!, viewport, insets);
  const proj = projectionFor(ring);
  const arcs = hits.map((h) => proj.arcOf(h));
  // いちばん長い間(前の終わり → 次の始まり)を探す。最後 → 最初は原点をまたぐ間。
  // 重なり合う遺伝子(次の始まりが前の終わりより手前)の間は 0(ほぼ一周と数えない。P5-1b で全遺伝子が出て見つかった)
  const mod = (x: number) => ((x % TAU) + TAU) % TAU;
  let longest = -1;
  let after = 0;
  for (let i = 0; i < arcs.length; i++) {
    const next = (i + 1) % arcs.length;
    // 始まりの差(最後 → 最初で差が 0 なら一周)から、前の遺伝子の長さを引く
    const step = mod(arcs[next]!.start - arcs[i]!.start) || (next === 0 ? TAU : 0);
    const gap = Math.max(0, step - mod(arcs[i]!.end - arcs[i]!.start));
    if (gap > longest) {
      longest = gap;
      after = next;
    }
  }
  // 弧は「いちばん長い間の次のヒット」から始まり、「その前のヒット」で終わる
  const start = arcs[after]!.start;
  const arc = Math.max(0, TAU - longest);
  if (arc > HITS_VIEW.maxArc) return null;
  const padded = Math.max(arc * (1 + HITS_VIEW.arcPaddingRatio * 2), proj.angleForBp(VIEW.geneWindowMinBp));
  return viewForArc(ring, (start + arc / 2) % TAU, padded, viewport, insets);
}
