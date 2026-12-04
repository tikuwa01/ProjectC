// 注目点ごとの「既定の視点」(カメラ)。DESIGN.md 4.3・4.6.1。画面を使わない純粋な関数。

import { angleToPoint, spanArc, spanLength, TAU } from "../model/geometry";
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

/** 弧(角度 from〜to、to は from より大きい)の中心を画面の中心に置き、弧の長さが画面の短い辺に収まる倍率 */
function viewForArc(ring: RingLayout, midAngle: number, arcBp: number, viewport: Viewport): Camera {
  const length = ring.length!;
  const target = Math.max(1, Math.min(viewport.width, viewport.height) - VIEW.genePadding * 2);
  const arcWorld = (arcBp / length) * TAU * ring.r;
  const k = target / arcWorld;
  const p = angleToPoint(ring.cx, ring.cy, ring.r, midAngle);
  return { k, x: viewport.width / 2 - p.x * k, y: viewport.height / 2 - p.y * k };
}

/** 遺伝子の窓(DESIGN.md 4.6.1): 遺伝子の長さの3倍、最小 3 kbp。環の長さは超えない */
export function geneWindowBp(position: Position, length: number): number {
  const bp = Math.max(spanLength(position, length) * VIEW.geneWindowFactor, VIEW.geneWindowMinBp);
  return Math.min(bp, length);
}

/** 遺伝子の視点: 窓の弧が画面の短い辺に収まり、遺伝子の中心が画面の中心 */
export function viewForGene(ring: RingLayout, position: Position, viewport: Viewport): Camera {
  const length = ring.length!;
  return viewForArc(ring, spanArc(position, length).mid, geneWindowBp(position, length), viewport);
}

/**
 * まとまりのラベル(「lac ×3」)を押したとき: まとまりの範囲が画面に収まり、
 * 隣どうしの目盛りの間が groupSplitPx 以上になる(=まとまりが分かれる)視点。
 * positions は並び順(start の順。原点をまたぐまとまりも、環をまわる順)。
 */
export function viewForGroup(ring: RingLayout, positions: Position[], viewport: Viewport): Camera {
  const length = ring.length!;
  const mids = positions.map((p) => spanArc(p, length).mid);
  // 最初の中心から時計回りに測った角度(原点をまたいでも連続にする)
  const rel = mids.map((m) => (((m - mids[0]!) % TAU) + TAU) % TAU);
  let minGap = Infinity;
  for (let i = 1; i < rel.length; i++) minGap = Math.min(minGap, rel[i]! - rel[i - 1]!);
  const first = spanArc(positions[0]!, length).start;
  const last = spanArc(positions[positions.length - 1]!, length).end;
  const spanAngle = (((last - first) % TAU) + TAU) % TAU || TAU;
  const mid = (first + spanAngle / 2) % TAU;
  const spanBp = (spanAngle / TAU) * length;
  const cam = viewForArc(ring, mid, Math.max(spanBp * 1.5, VIEW.geneWindowMinBp), viewport);
  // 目盛りの間が足りなければ、さらに寄る(まとまりの中心を画面の中心に保つ)
  if (Number.isFinite(minGap) && minGap > 0) {
    const gapPx = minGap * ring.r * cam.k;
    if (gapPx < VIEW.groupSplitPx) {
      const k = (cam.k * VIEW.groupSplitPx) / gapPx;
      const p = angleToPoint(ring.cx, ring.cy, ring.r, mid);
      return { k, x: viewport.width / 2 - p.x * k, y: viewport.height / 2 - p.y * k };
    }
  }
  return cam;
}
