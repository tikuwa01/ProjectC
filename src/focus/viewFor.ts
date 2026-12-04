// 注目点ごとの「既定の視点」(カメラ)。DESIGN.md 4.3・4.6.1。画面を使わない純粋な関数。

import { angleToPoint, spanLength, TAU } from "../model/geometry";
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

export function viewForList(world: Box, viewport: Viewport): Camera {
  return fitBounds(world, viewport, VIEW.listPadding);
}

/** 株の環すべて(プラスミドの枠を含む)を囲む箱 */
export function ringsBounds(rings: RingLayout[]): Box {
  const minX = Math.min(...rings.map((r) => r.cx - r.r));
  const maxX = Math.max(...rings.map((r) => r.cx + r.r));
  const minY = Math.min(...rings.map((r) => r.cy - r.r));
  const maxY = Math.max(...rings.map((r) => r.cy + r.r));
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

export function strainPadding(viewport: Viewport): number {
  const p = Math.min(viewport.width, viewport.height) * VIEW.strainPaddingRatio;
  return Math.min(VIEW.strainPaddingMax, Math.max(VIEW.strainPaddingMin, p));
}

/** 株の視点: 環とラベルの余白が画面に収まる */
export function viewForStrain(b: BacteriumLayout, viewport: Viewport): Camera {
  return fitBounds(ringsBounds(b.rings), viewport, strainPadding(viewport));
}

/** 画面のうち、詳細パネルなどが覆う分(px)。遺伝子は残りの部分の中心に置く */
export interface Insets {
  right: number;
  bottom: number;
}

export const NO_INSETS: Insets = { right: 0, bottom: 0 };

/** 覆われていない部分の大きさと中心 */
function freeArea(viewport: Viewport, insets: Insets) {
  const width = Math.max(1, viewport.width - insets.right);
  const height = Math.max(1, viewport.height - insets.bottom);
  return { width, height, cx: width / 2, cy: height / 2 };
}

/** 角度 midAngle を画面(覆われていない部分)の中心に置き、角度 arcAngle の弧が短い辺に収まる倍率 */
function viewForArc(ring: RingLayout, midAngle: number, arcAngle: number, viewport: Viewport, insets: Insets): Camera {
  const area = freeArea(viewport, insets);
  const target = Math.max(1, Math.min(area.width, area.height) - VIEW.genePadding * 2);
  const k = target / (arcAngle * ring.r);
  return centerOn(ring, midAngle, k, area);
}

function centerOn(ring: RingLayout, angle: number, k: number, area: { cx: number; cy: number }): Camera {
  const p = angleToPoint(ring.cx, ring.cy, ring.r, angle);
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
    const gapPx = minGap * ring.r * cam.k;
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
export function viewForHits(ring: RingLayout, hits: readonly Position[], viewport: Viewport): Camera | null {
  if (hits.length === 0) return null;
  if (hits.length === 1) return viewForGene(ring, hits[0]!, viewport);
  const proj = projectionFor(ring);
  const arcs = hits.map((h) => proj.arcOf(h));
  // いちばん長い間(前の終わり → 次の始まり)を探す。最後 → 最初は原点をまたぐ間
  let longest = -1;
  let after = 0;
  for (let i = 0; i < arcs.length; i++) {
    const next = (i + 1) % arcs.length;
    const gap = (((arcs[next]!.start - arcs[i]!.end) % TAU) + TAU) % TAU;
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
  return viewForArc(ring, (start + arc / 2) % TAU, padded, viewport, NO_INSETS);
}
