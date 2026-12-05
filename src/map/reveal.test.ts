import { describe, expect, it } from "vitest";
import { mergeInsets, revealShift } from "./reveal";

const VP = { width: 1000, height: 600 };
const label = (x: number, y: number, width = 100) => ({ x, y, width, height: 20 });

describe("revealShift(下見で隠れるときだけ最小限ずらす)", () => {
  it("隠れていなければ動かさない", () => {
    expect(revealShift({ x: 300, y: 300 }, label(310, 290), VP, { right: 360 })).toEqual({ dx: 0, dy: 0 });
  });

  it("右のパネルに隠れる → 入りきる最小の量だけ左へ", () => {
    // 見える範囲の右端は 1000 - 360 - 12 = 628。ラベルの右端は 700
    const s = revealShift({ x: 590, y: 300 }, label(600, 290), VP, { right: 360 });
    expect(s).toEqual({ dx: -72, dy: 0 });
  });

  it("目盛りだけ隠れていても動かす", () => {
    const s = revealShift({ x: 700, y: 300 }, label(500, 290, 190), VP, { right: 360 });
    expect(s.dx).toBe(628 - 700);
  });

  it("下のパネルに隠れる → 上へ", () => {
    const s = revealShift({ x: 200, y: 500 }, label(210, 490), VP, { bottom: 200 });
    // 見える範囲の下端は 600 - 200 - 12 = 388。ラベルの下端は 510
    expect(s).toEqual({ dx: 0, dy: 388 - 510 });
  });

  it("左のタグの一覧と右のパネルの両方を避ける", () => {
    const insets = mergeInsets({ left: 220 }, { right: 360 });
    expect(insets).toEqual({ left: 220, right: 360 });
    // 左の一覧に隠れる
    expect(revealShift({ x: 240, y: 300 }, label(130, 290, 100), VP, insets).dx).toBe(232 - 130);
  });

  it("入りきらないときは、目盛りの側を優先する", () => {
    // 見える範囲は 12..128(幅 116)。目盛りは左端、ラベルは右へ 300px
    const s = revealShift({ x: 500, y: 300 }, label(500, 290, 300), { width: 500, height: 600 }, { right: 360 });
    expect(s.dx).toBe(12 - 500);
    // 目盛りが右端(ラベルは左へ伸びる)
    const t = revealShift({ x: 400, y: 300 }, label(100, 290, 300), { width: 500, height: 600 }, { right: 360 });
    expect(t.dx).toBe(128 - 400);
  });

  it("mergeInsets は辺ごとに大きい方", () => {
    expect(mergeInsets({ bottom: 100 }, { bottom: 300, left: 0 }, {})).toEqual({ bottom: 300 });
  });
});
