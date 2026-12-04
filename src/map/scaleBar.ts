// 縮尺バー(DESIGN.md 4.6.1)。1・2・5 × 10ⁿ bp の切りのよい長さで、バーが 60〜150px になるものを選ぶ。

export const SCALE_BAR_PX = { min: 60, max: 150 } as const;

export interface ScaleBar {
  bp: number;
  px: number;
  text: string;
}

export function formatBp(bp: number): string {
  if (bp >= 1_000_000) return `${bp / 1_000_000} Mbp`;
  if (bp >= 1_000) return `${bp / 1_000} kbp`;
  return `${bp} bp`;
}

/** @param bpPerPx 画面の 1px あたりの塩基数 */
export function niceScaleBar(bpPerPx: number): ScaleBar {
  const minBp = SCALE_BAR_PX.min * bpPerPx;
  let exp = Math.floor(Math.log10(minBp));
  for (;;) {
    for (const m of [1, 2, 5]) {
      const bp = m * 10 ** exp;
      if (bp >= minBp - 1e-9) {
        // 1 bp 未満にはしない
        const value = Math.max(1, Math.round(bp));
        return { bp: value, px: value / bpPerPx, text: formatBp(value) };
      }
    }
    exp += 1;
  }
}

/** 環(長さ length bp、画面上の半径 radiusPx)の 1px あたりの塩基数 */
export function bpPerPx(length: number, radiusPx: number): number {
  return length / (Math.PI * 2 * radiusPx);
}
