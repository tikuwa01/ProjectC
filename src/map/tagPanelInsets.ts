// タグの一覧(F-05)が覆う分と、小さい窓で一覧を閉じるかの判定(SPEC.md 4章、DESIGN.md 4.6.4 C)。画面を使わない純粋な関数。
// 一覧の置き場所は CSS が決めるので、ここでは描かれた一覧の矩形から求める(CSS の値を写さない)。

import { freeArea, type Insets } from "../focus/viewFor";
import type { Viewport } from "./camera";

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** 見える範囲の短い辺がこれ未満なら、タグを選ぶたびに一覧を閉じる */
export const TAG_PANEL_MIN_FREE_PX = 240;

/** 一覧の分の余白(一覧の縁に、ヒットの名前がくっつかないように) */
const GAP_PX = 8;

/**
 * 一覧を避ける見える範囲: 一覧の左・上・右・下のうち、残る範囲がいちばん広くなる側だけを残す。
 * 一覧がない(null)か、画面の外にあれば、何も覆わない。
 */
export function insetsAvoiding(rect: Rect | null, viewport: Viewport): Insets {
  if (!rect || rect.right <= 0 || rect.bottom <= 0 || rect.left >= viewport.width || rect.top >= viewport.height)
    return {};
  const candidates: Insets[] = [
    // 一覧の右側を使う(一覧は左にある)
    { left: Math.min(viewport.width, rect.right + GAP_PX) },
    // 一覧の左側を使う
    { right: Math.min(viewport.width, viewport.width - rect.left + GAP_PX) },
    // 一覧の下側を使う
    { top: Math.min(viewport.height, rect.bottom + GAP_PX) },
    // 一覧の上側を使う(一覧は下から出るシート)
    { bottom: Math.min(viewport.height, viewport.height - rect.top + GAP_PX) },
  ];
  const area = (i: Insets) => {
    const a = freeArea(viewport, i);
    return a.width * a.height;
  };
  return candidates.reduce((best, c) => (area(c) > area(best) ? c : best));
}

/** 一覧を開いたままでは見える範囲が狭すぎるか(タグを選ぶたびに閉じる) */
export function tooSmallWithPanel(insets: Insets, viewport: Viewport): boolean {
  const a = freeArea(viewport, insets);
  return Math.min(a.width, a.height) < TAG_PANEL_MIN_FREE_PX;
}
