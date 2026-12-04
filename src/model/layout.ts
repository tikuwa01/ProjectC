// 環と細菌の配置(docs/DESIGN.md 2.6・4.1)。画面を使わない純粋な関数。
// 寸法は下の定数にまとめる。T3 以降に見た目で調整する。

import type { Replicon, Strain } from "./types";
import { isPresent } from "./types";

/** 1株の中の配置の寸法(単位: 染色体の半径 = 1) */
export const STRAIN_LAYOUT = {
  /** プラスミドの半径の下限・上限(SPEC.md 7章) */
  plasmidMinRadius: 0.15,
  plasmidMaxRadius: 0.4,
  /** present: false の枠の半径 */
  absentFrameRadius: 0.25,
  /** 染色体の縁から、プラスミドの列の縁までの隙間 */
  columnGap: 0.3,
  /** プラスミドどうしの縦の隙間 */
  ringGap: 0.15,
} as const;

/** 細菌一覧の寸法(ワールド座標の単位) */
export const LIST_LAYOUT = {
  bodyWidth: 300,
  bodyHeight: 180,
  /** 細菌どうしの横の隙間 */
  bodyGap: 80,
  /** 体の縁から、中の環までの余白 */
  bodyPadding: 24,
} as const;

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface RingLayout {
  repliconId: string;
  kind: Replicon["kind"];
  /** DNA 分子の名前(例「染色体」「pSYSA」)。プラスミドの環の中に出す(Q-18) */
  name: string;
  present: boolean;
  /** 長さ(bp)。present: false の枠は null */
  length: number | null;
  cx: number;
  cy: number;
  r: number;
}

export interface StrainRings {
  rings: RingLayout[];
  /** 環全体を囲む枠(中心が原点になるように置いてある) */
  bounds: Box;
}

export interface BacteriumLayout {
  strainId: string;
  available: boolean;
  /** 体(角の丸い箱) */
  body: Box & { cornerRadius: number };
  /** ワールド座標の環。準備中の枠は空 */
  rings: RingLayout[];
  /** 株の中の座標(染色体の半径 = 1)からワールドへの倍率 */
  scale: number;
}

/** プラスミドの半径: √(長さの比) を下限・上限に収める(SPEC.md 7章) */
export function plasmidRadius(plasmidLength: number, chromosomeLength: number): number {
  const { plasmidMinRadius, plasmidMaxRadius } = STRAIN_LAYOUT;
  return Math.min(plasmidMaxRadius, Math.max(plasmidMinRadius, Math.sqrt(plasmidLength / chromosomeLength)));
}

/**
 * 1株の中の環の配置。染色体(最初の present な chromosome)を左に半径 1 で置き、
 * ほかの DNA 分子(プラスミドと present: false の枠)を右に縦に並べる。全体の中心が原点。
 */
export function layoutStrain(strain: Strain): StrainRings {
  const main = strain.replicons.find((r) => r.kind === "chromosome" && isPresent(r));
  if (!main || !isPresent(main)) throw new Error(`株 ${strain.id}: present な染色体がありません`);
  const others = strain.replicons.filter((r) => r !== main);
  const { absentFrameRadius, columnGap, ringGap } = STRAIN_LAYOUT;

  const radii = others.map((r) => (isPresent(r) ? plasmidRadius(r.length, main.length) : absentFrameRadius));
  const columnWidth = Math.max(0, ...radii.map((r) => r * 2));
  const columnHeight = radii.reduce((h, r) => h + r * 2, 0) + ringGap * Math.max(0, radii.length - 1);
  const columnX = 1 + columnGap + columnWidth / 2;

  const ring = (r: Replicon, cx: number, cy: number, radius: number): RingLayout => ({
    repliconId: r.id,
    kind: r.kind,
    name: r.name,
    present: r.present,
    length: r.present ? r.length : null,
    cx,
    cy,
    r: radius,
  });
  const rings: RingLayout[] = [ring(main, 0, 0, 1)];
  let y = -columnHeight / 2;
  others.forEach((r, i) => {
    const radius = radii[i]!;
    rings.push(ring(r, columnX, y + radius, radius));
    y += radius * 2 + ringGap;
  });

  // 囲む枠を出し、中心が原点になるようにずらす
  const minX = Math.min(...rings.map((r) => r.cx - r.r));
  const maxX = Math.max(...rings.map((r) => r.cx + r.r));
  const minY = Math.min(...rings.map((r) => r.cy - r.r));
  const maxY = Math.max(...rings.map((r) => r.cy + r.r));
  const dx = (minX + maxX) / 2;
  const dy = (minY + maxY) / 2;
  return {
    rings: rings.map((r) => ({ ...r, cx: r.cx - dx, cy: r.cy - dy })),
    bounds: { x: minX - dx, y: minY - dy, width: maxX - minX, height: maxY - minY },
  };
}

/** 細菌一覧の配置。displayOrder の順に横に並べ、全体の中心を (0, 0) にする */
export function layoutList(strains: Strain[]): BacteriumLayout[] {
  const { bodyWidth, bodyHeight, bodyGap, bodyPadding } = LIST_LAYOUT;
  const ordered = [...strains].sort((a, b) => a.displayOrder - b.displayOrder);
  const totalWidth = ordered.length * bodyWidth + Math.max(0, ordered.length - 1) * bodyGap;
  return ordered.map((s, i) => {
    const x = -totalWidth / 2 + i * (bodyWidth + bodyGap);
    const body = { x, y: -bodyHeight / 2, width: bodyWidth, height: bodyHeight, cornerRadius: bodyHeight / 2 };
    if (!s.available) return { strainId: s.id, available: false, body, rings: [], scale: 0 };
    const inner = layoutStrain(s);
    // 角の丸みの分も考えて、内側の箱は高さの余白を横にも取る
    const innerW = bodyWidth - bodyPadding * 2 - (bodyHeight - bodyPadding * 2) * 0.3;
    const innerH = bodyHeight - bodyPadding * 2;
    const scale = Math.min(innerW / inner.bounds.width, innerH / inner.bounds.height);
    const cx = x + bodyWidth / 2;
    const rings = inner.rings.map((r) => ({ ...r, cx: cx + r.cx * scale, cy: r.cy * scale, r: r.r * scale }));
    return { strainId: s.id, available: true, body, rings, scale };
  });
}
