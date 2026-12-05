// 表示名の一括切り替え(F-06。SPEC.md 4章、DESIGN.md 4.4)。画面を使わない純粋な関数。

import type { Gene } from "../model/types";

/** 表示名の種類: 遺伝子名 / タンパク質名 / 通称 */
export type DisplayMode = "symbol" | "protein" | "alias";

export const DISPLAY_MODES: readonly { mode: DisplayMode; label: string }[] = [
  { mode: "symbol", label: "遺伝子名" },
  { mode: "protein", label: "タンパク質名" },
  { mode: "alias", label: "通称" },
];

export function displayModeLabel(mode: DisplayMode): string {
  return DISPLAY_MODES.find((d) => d.mode === mode)!.label;
}

/** 地図の上で、これより長い名前は切る(文字数。サロゲートペアも1文字) */
export const LABEL_MAX_CHARS = 12;

/** その遺伝子の表示名(全文)。周辺の遺伝子はいつも遺伝子名、空なら遺伝子名 */
export function labelText(gene: Gene, mode: DisplayMode): string {
  if (gene.origin === "neighbor" || mode === "symbol") return gene.symbol;
  const v = mode === "protein" ? gene.proteinName : gene.alias;
  return v && v.trim() !== "" ? v.trim() : gene.symbol;
}

/** 地図の上に出すために、長い名前を「…」で切る */
export function truncateLabel(text: string, max = LABEL_MAX_CHARS): string {
  const chars = [...text];
  if (chars.length <= max) return text;
  return `${chars.slice(0, max).join("").trimEnd()}…`;
}
