import { describe, expect, it } from "vitest";
import type { Gene, Replicon } from "../model/types";
import { ORIGIN_TEXT, panelInsets, positionText, symbolSourceNote } from "./GenePanel";

describe("詳細パネル", () => {
  it("パソコンは右 360px、スマートフォンは下(高さの 45%、最大 360px)を覆う", () => {
    expect(panelInsets({ width: 1280, height: 800 })).toEqual({ right: 360, bottom: 0 });
    expect(panelInsets({ width: 412, height: 600 })).toEqual({ right: 0, bottom: 270 });
    expect(panelInsets({ width: 412, height: 915 })).toEqual({ right: 0, bottom: 360 });
  });

  it("札は中身の出どころを表す言葉(開発の用語「初期データ」は出さない。P5-1b)", () => {
    expect(ORIGIN_TEXT.initial).toBe("手書きの説明");
    expect(ORIGIN_TEXT.neighbor).toBeNull();
    expect(Object.values(ORIGIN_TEXT).some((t) => t?.includes("初期データ"))).toBe(false);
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

  it("名前を UniProt から取った遺伝子だけ、出どころを書く(Q-30)", () => {
    expect(symbolSourceNote({ symbolSource: "uniprot" })).toBe("名前は UniProt から(NCBI に遺伝子名がないため)");
    expect(symbolSourceNote({})).toBeNull();
  });
});
