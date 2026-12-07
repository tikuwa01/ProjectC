import { describe, expect, it } from "vitest";
import { angleOf, l1Alpha, LIST_TEXT_FADE, listContentAlpha, ringOnScreen, visibleAngleRange } from "./semantic";

describe("l1Alpha", () => {
  it("40px 以下は 0、80px 以上は 1、間は増えていく", () => {
    expect(l1Alpha(10)).toBe(0);
    expect(l1Alpha(40)).toBe(0);
    expect(l1Alpha(80)).toBe(1);
    expect(l1Alpha(500)).toBe(1);
    expect(l1Alpha(50)).toBeLessThan(l1Alpha(60));
    expect(l1Alpha(60)).toBeCloseTo(0.5);
  });
});

describe("angleOf", () => {
  it("0 が真上、時計回り", () => {
    expect(angleOf({ x: 0, y: 0 }, { x: 0, y: -1 })).toBeCloseTo(0);
    expect(angleOf({ x: 0, y: 0 }, { x: 1, y: 0 })).toBeCloseTo(Math.PI / 2);
    expect(angleOf({ x: 0, y: 0 }, { x: -1, y: 0 })).toBeCloseTo((Math.PI * 3) / 2);
  });
});

describe("visibleAngleRange", () => {
  const vp = { width: 1280, height: 720 };
  it("環が小さい・中心が画面にあるときは全周(null)", () => {
    expect(visibleAngleRange({ x: 640, y: 360 }, 300, vp, 64)).toBeNull();
    expect(visibleAngleRange({ x: 640, y: 1e6 }, 100, vp, 64)).toBeNull();
  });
  it("大きく拡大して環の上端だけが見えるとき: 角度 0 をまたぐ狭い範囲", () => {
    const r = 2_000_000;
    const range = visibleAngleRange({ x: 640, y: 300 + r }, r, vp, 64)!;
    expect(range.from).toBeGreaterThan(Math.PI); // 少し左(角度 2π の手前)から
    expect(range.to).toBeLessThan(0.01); // 少し右まで
  });
});

describe("ringOnScreen", () => {
  const vp = { width: 800, height: 600 };
  it("画面の中の環、画面をまたぐ大きな環は true", () => {
    expect(ringOnScreen({ x: 400, y: 300 }, 100, vp)).toBe(true);
    expect(ringOnScreen({ x: 400, y: 5000 }, 4800, vp)).toBe(true);
  });
  it("画面の外の環、画面を囲んで線が画面の外にある環は false", () => {
    expect(ringOnScreen({ x: 3000, y: 300 }, 1000, vp)).toBe(false);
    expect(ringOnScreen({ x: 400, y: 300 }, 5000, vp)).toBe(false);
  });
});

describe("listContentAlpha(一覧では株の中身を出さない。P5-1)", () => {
  it("一覧の倍率では 0、寄ると 1 まで切れ目なく増える", () => {
    expect(listContentAlpha(2, 2)).toBe(0);
    expect(listContentAlpha(2 * LIST_TEXT_FADE.from, 2)).toBe(0);
    expect(listContentAlpha(2 * LIST_TEXT_FADE.to, 2)).toBe(1);
    expect(listContentAlpha(20, 2)).toBe(1);
    let prev = 0;
    for (let r = 1; r <= 2; r += 0.01) {
      const a = listContentAlpha(2 * r, 2);
      expect(a).toBeGreaterThanOrEqual(prev);
      expect(a - prev).toBeLessThan(0.05);
      prev = a;
    }
  });
  it("一覧の倍率がなければ掛けない", () => {
    expect(listContentAlpha(1, undefined)).toBe(1);
  });
});
