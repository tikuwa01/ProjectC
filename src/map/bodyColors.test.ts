// 株ごとの体の色が、上に描くものを読めなくしないか(SPEC.md 4章、P4 タスクA)。
import { describe, expect, it } from "vitest";
import { realData } from "../model/fixtures.test-util";
import { COLORS } from "./drawScene";
import { GENE_COLORS } from "./drawGenes";

/** WCAG の相対輝度 */
function luminance(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = c.map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** コントラスト比(1〜21) */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}

describe("体の色(data/strains.json の appearance)", () => {
  const strains = realData().strains.filter((s) => s.available);

  it("使える株にはすべて appearance がある", () => {
    for (const s of strains) expect(s.appearance, s.id).not.toBeNull();
  });

  for (const s of realData().strains.filter((x) => x.appearance)) {
    const { fill, stroke } = s.appearance!;
    it(`${s.id}: 文字 4.5 以上、環の線・初期データの目盛り・縁 3 以上`, () => {
      expect(contrast(GENE_COLORS.label, fill)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(COLORS.ring, fill)).toBeGreaterThanOrEqual(3);
      expect(contrast(GENE_COLORS.tickInitial, fill)).toBeGreaterThanOrEqual(3);
      expect(contrast(GENE_COLORS.tickFocus, fill)).toBeGreaterThanOrEqual(3);
      // 体の縁は、背景の上で見える
      expect(contrast(stroke, COLORS.background)).toBeGreaterThanOrEqual(3);
    });
    it(`${s.id}: 灰色(周辺の遺伝子)と橙(訪問者の追加)は、今までの緑の上より 0.3 以上は下がらない`, () => {
      // もともと控えめな色なので、4.5・3 の条件ではなく、今までの見え方を保つ条件にする
      for (const fg of [GENE_COLORS.labelNeighbor, GENE_COLORS.tickNeighbor, GENE_COLORS.tickVisitor]) {
        expect(contrast(fg, fill)).toBeGreaterThanOrEqual(contrast(fg, COLORS.bodyFill) - 0.3);
      }
    });
  }

  it("株どうしの色は違う", () => {
    const fills = strains.map((s) => s.appearance?.fill);
    expect(new Set(fills).size).toBe(fills.length);
  });
});
