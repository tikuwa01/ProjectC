import { describe, expect, it } from "vitest";
import { OFFSCREEN_MARGIN_PX, ringNearViewport } from "./drawScene";
import type { RingLayout } from "../model/layout";

const ring = (cx: number, cy: number, r: number): RingLayout => ({
  repliconId: "x:chr",
  kind: "chromosome",
  name: "染色体",
  present: true,
  length: 1000,
  cx,
  cy,
  r,
});
const vp = { width: 800, height: 600 };
const cam = { x: 0, y: 0, k: 1 };

describe("ringNearViewport(画面から外れた株は描かない)", () => {
  it("画面の中の環は描く", () => {
    expect(ringNearViewport(ring(400, 300, 100), cam, vp)).toBe(true);
  });
  it("中心が画面の外でも、環か余白が画面にかかれば描く", () => {
    expect(ringNearViewport(ring(-100 - OFFSCREEN_MARGIN_PX + 1, 300, 100), cam, vp)).toBe(true);
    expect(ringNearViewport(ring(400, 600 + 100 + OFFSCREEN_MARGIN_PX - 1, 100), cam, vp)).toBe(true);
  });
  it("環と余白がまるごと画面の外なら描かない", () => {
    expect(ringNearViewport(ring(-100 - OFFSCREEN_MARGIN_PX - 1, 300, 100), cam, vp)).toBe(false);
    expect(ringNearViewport(ring(800 + 100 + OFFSCREEN_MARGIN_PX + 1, 300, 100), cam, vp)).toBe(false);
  });
  it("カメラの倍率と位置を入れて画面上で比べる", () => {
    // 世界 (1000, 0) r 10 → 倍率 2・ずらし -1500 で画面 (500, 0) r 20
    expect(ringNearViewport(ring(1000, 0, 10), { x: -1500, y: 0, k: 2 }, vp)).toBe(true);
    expect(ringNearViewport(ring(1000, 0, 10), { x: 0, y: 0, k: 2 }, vp)).toBe(false);
  });
});
