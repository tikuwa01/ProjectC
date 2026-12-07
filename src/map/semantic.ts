// セマンティックズーム(DESIGN.md 4.1・4.2): 描く内容を「画面上の大きさ」で切り替える。

import type { Point, Viewport } from "./camera";

/** L0 → L1 のフェード: 染色体の環の半径(画面上の px)がこの範囲で 0 → 1 */
export const L1_FADE = { from: 40, to: 80 } as const;

/** L1 の濃さ(0〜1)。なめらかに変える(smoothstep) */
export function l1Alpha(ringRadiusPx: number): number {
  const t = Math.min(1, Math.max(0, (ringRadiusPx - L1_FADE.from) / (L1_FADE.to - L1_FADE.from)));
  return t * t * (3 - 2 * t);
}

/**
 * 一覧では株の中の文字・目盛りを出さない(P5-1、2026-12-07 ユーザーが A案に決定)。
 * 一覧の倍率(listK)からの拡大率がこの範囲で 0 → 1。一覧の倍率では 0 で、株へ寄る途中でなめらかに出る
 */
export const LIST_TEXT_FADE = { from: 1.1, to: 1.6 } as const;

/** 一覧の倍率 listK に対する、株の中身の濃さの掛け率(0〜1、smoothstep)。listK がなければ 1 */
export function listContentAlpha(k: number, listK: number | undefined): number {
  if (!listK || listK <= 0) return 1;
  const t = Math.min(1, Math.max(0, (k / listK - LIST_TEXT_FADE.from) / (LIST_TEXT_FADE.to - LIST_TEXT_FADE.from)));
  return t * t * (3 - 2 * t);
}

/** 角度(0 が真上、時計回り)を [0, 2π) に */
export function normAngle(a: number): number {
  const t = a % (Math.PI * 2);
  return t < 0 ? t + Math.PI * 2 : t;
}

/** 中心 c から見た点 p の角度(0 が真上、時計回り) */
export function angleOf(c: Point, p: Point): number {
  return normAngle(Math.atan2(p.x - c.x, -(p.y - c.y)));
}

/**
 * 画面に入っている、環の上の角度の範囲。全周が対象なら null。
 * 環の中心が画面から遠いとき(大きく拡大したとき)だけ範囲を絞る。
 * 戻り値の from から時計回りに to まで(to < from なら角度 0 をまたぐ)。
 */
export function visibleAngleRange(
  center: Point,
  radiusPx: number,
  viewport: Viewport,
  margin: number,
): { from: number; to: number } | null {
  const corners: Point[] = [
    { x: -margin, y: -margin },
    { x: viewport.width + margin, y: -margin },
    { x: viewport.width + margin, y: viewport.height + margin },
    { x: -margin, y: viewport.height + margin },
  ];
  const inside =
    center.x >= -margin &&
    center.x <= viewport.width + margin &&
    center.y >= -margin &&
    center.y <= viewport.height + margin;
  // 中心が画面の近く、または環が小さいときは全周
  if (inside || radiusPx < Math.max(viewport.width, viewport.height) * 2) return null;
  // 中心が画面の外: 画面の角が見える角度の範囲(180°未満)が、見えている弧を含む
  const angles = corners.map((p) => angleOf(center, p));
  const ref = angles[0]!;
  const rel = angles.map((a) => {
    let d = a - ref;
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return d;
  });
  return { from: normAngle(ref + Math.min(...rel)), to: normAngle(ref + Math.max(...rel)) };
}

/** 環の線(半径 radiusPx の円)が画面に一部でも入っているか(周辺の遺伝子を読むかの判断に使う。Q-18) */
export function ringOnScreen(center: Point, radiusPx: number, viewport: Viewport): boolean {
  const nx = Math.min(Math.max(center.x, 0), viewport.width);
  const ny = Math.min(Math.max(center.y, 0), viewport.height);
  const near = Math.hypot(center.x - nx, center.y - ny);
  const far = Math.max(
    ...[
      [0, 0],
      [viewport.width, 0],
      [0, viewport.height],
      [viewport.width, viewport.height],
    ].map(([x, y]) => Math.hypot(center.x - x!, center.y - y!)),
  );
  return near <= radiusPx && radiusPx <= far;
}
