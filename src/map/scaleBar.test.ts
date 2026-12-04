import { describe, expect, it } from "vitest";
import { bpPerPx, formatBp, niceScaleBar, SCALE_BAR_PX } from "./scaleBar";

describe("niceScaleBar", () => {
  it("1・2・5 × 10ⁿ の値で、60〜150px に収まる", () => {
    for (const bpp of [0.33, 0.5, 1, 7.3, 2462, 15_000, 123_456]) {
      const s = niceScaleBar(bpp);
      expect(s.px).toBeGreaterThanOrEqual(SCALE_BAR_PX.min - 1e-6);
      expect(s.px).toBeLessThanOrEqual(SCALE_BAR_PX.max + 1e-6);
      expect(String(s.bp)).toMatch(/^[125]0*$/);
    }
  });
  it("MG1655 の L1(半径300px)では 200 kbp", () => {
    expect(niceScaleBar(bpPerPx(4641652, 300)).text).toBe("200 kbp");
  });
  it("極端に拡大しても 1 bp より小さくしない", () => {
    expect(niceScaleBar(0.001).bp).toBe(1);
  });
});

describe("formatBp", () => {
  it("単位", () => {
    expect(formatBp(500)).toBe("500 bp");
    expect(formatBp(2000)).toBe("2 kbp");
    expect(formatBp(1_000_000)).toBe("1 Mbp");
  });
});
