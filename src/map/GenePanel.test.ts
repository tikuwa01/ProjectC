import { describe, expect, it } from "vitest";
import type { Gene, Replicon } from "../model/types";
import { panelInsets, positionText } from "./GenePanel";

describe("詳細パネル", () => {
  it("パソコンは右 360px、スマートフォンは下(高さの 45%、最大 360px)を覆う", () => {
    expect(panelInsets({ width: 1280, height: 800 })).toEqual({ right: 360, bottom: 0 });
    expect(panelInsets({ width: 412, height: 600 })).toEqual({ right: 0, bottom: 270 });
    expect(panelInsets({ width: 412, height: 915 })).toEqual({ right: 0, bottom: 360 });
  });

  it("位置・鎖・長さの書き方(原点をまたぐ遺伝子も)", () => {
    const r = { length: 1000 } as Replicon;
    const g = (start: number, end: number, strand: "+" | "-") => ({ position: { start, end, strand } }) as Gene;
    expect(positionText(g(363_231, 366_305, "-"), { length: 4_641_652 } as Replicon)).toBe(
      "363,231–366,305 / −鎖 / 3,075 bp",
    );
    expect(positionText(g(990, 10, "+"), r)).toBe("990–10 / +鎖 / 21 bp");
    expect(positionText({ position: null } as Gene, r)).toBeNull();
  });
});
