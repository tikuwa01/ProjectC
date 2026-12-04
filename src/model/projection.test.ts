import { describe, expect, it } from "vitest";
import { bpToAngle, spanArc } from "./geometry";
import { uniformProjection } from "./projection";

describe("uniformProjection(等速の変換)", () => {
  const L = 4_641_652;
  const p = uniformProjection(L);

  it("角度は今までの計算(geometry)と同じ", () => {
    for (const bp of [1, 190, 366_305, L]) expect(p.angleOf(bp)).toBe(bpToAngle(bp, L));
    for (const span of [
      { start: 363_231, end: 366_305 },
      { start: L - 10, end: 20 },
    ])
      expect(p.arcOf(span)).toEqual(spanArc(span, L));
  });

  it("角度 → 塩基は、塩基 → 角度の逆", () => {
    for (const bp of [1, 2, 1000, L]) expect(p.bpAt(p.angleOf(bp) + 1e-9)).toBe(bp);
    expect(p.bpAt(-1e-9)).toBe(L);
    expect(p.angleForBp(L)).toBeCloseTo(Math.PI * 2);
  });

  it("同じ長さなら同じ変換を返す", () => {
    expect(uniformProjection(L)).toBe(p);
  });
});
