import { describe, expect, it } from "vitest";
import { insetsAvoiding, TAG_PANEL_MIN_FREE_PX, tooSmallWithPanel } from "./tagPanelInsets";

describe("タグの一覧を避ける見える範囲(F-05)", () => {
  it("一覧がなければ何も覆わない", () => {
    expect(insetsAvoiding(null, { width: 800, height: 445 })).toEqual({});
  });

  it("左の小窓(800×445): 左を空ける", () => {
    const vp = { width: 800, height: 445 };
    expect(insetsAvoiding({ left: 10, top: 106, right: 310, bottom: 435 }, vp)).toEqual({ left: 318 });
  });

  it("下から出るシート(スマートフォン縦 412×839): 下を空ける", () => {
    const vp = { width: 412, height: 839 };
    expect(insetsAvoiding({ left: 0, top: 479, right: 412, bottom: 839 }, vp)).toEqual({ bottom: 368 });
  });

  it("小さいスマートフォン横(667×375)の左の小窓: 左を空ける", () => {
    const vp = { width: 667, height: 375 };
    expect(insetsAvoiding({ left: 10, top: 106, right: 310, bottom: 365 }, vp)).toEqual({ left: 318 });
  });

  it(`見える範囲の短い辺が ${TAG_PANEL_MIN_FREE_PX}px 未満なら閉じる`, () => {
    // とても小さい縦長の窓 400×420: シートが 45%
    const vp = { width: 400, height: 420 };
    const sheet = insetsAvoiding({ left: 0, top: 231, right: 400, bottom: 420 }, vp);
    expect(tooSmallWithPanel(sheet, vp)).toBe(true);
    expect(tooSmallWithPanel({ left: 318 }, { width: 800, height: 445 })).toBe(false);
    expect(tooSmallWithPanel({ bottom: 360 }, { width: 412, height: 839 })).toBe(false);
    // 境目: 短い辺がちょうど 240px なら閉じない
    expect(tooSmallWithPanel({ bottom: 160 }, { width: 500, height: 400 })).toBe(false);
    expect(tooSmallWithPanel({ bottom: 161 }, { width: 500, height: 400 })).toBe(true);
  });
});
