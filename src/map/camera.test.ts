import { describe, expect, it } from "vitest";
import { fitBounds, screenToWorld, unionBoxes, worldToScreen, zoomAt } from "./camera";

describe("camera", () => {
  it("ワールド ↔ 画面の変換は往復で元に戻る", () => {
    const c = { x: 123.4, y: -56.7, k: 3456.7 };
    const p = { x: -12.345, y: 67.89 };
    const back = screenToWorld(c, worldToScreen(c, p));
    expect(back.x).toBeCloseTo(p.x, 9);
    expect(back.y).toBeCloseTo(p.y, 9);
  });

  it("fitBounds: 箱が余白を残して画面の中央に収まる", () => {
    const box = { x: -530, y: -90, width: 1060, height: 180 };
    const c = fitBounds(box, { width: 1280, height: 720 }, 32);
    expect(c.k).toBeCloseTo((1280 - 64) / 1060, 12);
    const tl = worldToScreen(c, { x: box.x, y: box.y });
    const br = worldToScreen(c, { x: box.x + box.width, y: box.y + box.height });
    expect(tl.x).toBeCloseTo(32);
    expect(br.x).toBeCloseTo(1280 - 32);
    expect((tl.y + br.y) / 2).toBeCloseTo(360);
  });

  it("縦長の画面(スマートフォン)では幅で決まる", () => {
    const c = fitBounds({ x: 0, y: 0, width: 1000, height: 100 }, { width: 400, height: 800 }, 20);
    expect(c.k).toBeCloseTo(360 / 1000, 12);
  });

  it("zoomAt: 指定した画面の点の下にあるワールドの点は動かない(3万倍でも)", () => {
    const c0 = { x: 10, y: 20, k: 1.2 };
    const at = { x: 400.5, y: 300.25 };
    const w = screenToWorld(c0, at);
    const c1 = zoomAt(c0, at, 30_000);
    const s = worldToScreen(c1, w);
    expect(s.x).toBeCloseTo(at.x, 6);
    expect(s.y).toBeCloseTo(at.y, 6);
    expect(c1.k).toBeCloseTo(36_000, 6);
  });

  it("unionBoxes", () => {
    expect(
      unionBoxes([
        { x: 0, y: 0, width: 10, height: 5 },
        { x: 20, y: -5, width: 5, height: 5 },
      ]),
    ).toEqual({ x: 0, y: -5, width: 25, height: 10 });
  });
});
