import { describe, expect, it } from "vitest";
import { LocationError, parseLocation, spanLength } from "../scripts/lib/location.js";

const L = 1000;

describe("parseLocation", () => {
  it("+鎖の区間", () => {
    expect(parseLocation("10..99", L)).toEqual({ start: 10, end: 99, strand: "+" });
  });

  it("complement は −鎖", () => {
    expect(parseLocation("complement(200..299)", L)).toEqual({ start: 200, end: 299, strand: "-" });
  });

  it("読み枠のずれの join は外側の両端と区切りを残す(重なっていても原点またぎと間違えない)", () => {
    expect(parseLocation("join(300..350,350..420)", L)).toEqual({
      start: 300,
      end: 420,
      strand: "+",
      segments: [
        { start: 300, end: 350 },
        { start: 350, end: 420 },
      ],
    });
  });

  it("−鎖の join はゲノム上の向きに並べ直す", () => {
    expect(parseLocation("complement(join(10..20,30..40))", L)).toEqual({
      start: 10,
      end: 40,
      strand: "-",
      segments: [
        { start: 10, end: 20 },
        { start: 30, end: 40 },
      ],
    });
    expect(parseLocation("join(complement(30..40),complement(10..20))", L)).toMatchObject({
      start: 10,
      end: 40,
      strand: "-",
    });
  });

  it("原点をまたぐ遺伝子は start > end。原点で切れているだけなら segments は付けない", () => {
    expect(parseLocation("join(951..1000,1..40)", L)).toEqual({ start: 951, end: 40, strand: "+" });
    expect(parseLocation("complement(join(951..1000,1..40))", L)).toEqual({ start: 951, end: 40, strand: "-" });
  });

  it("原点をまたぎ、さらに区切りがあるときは segments を残す", () => {
    expect(parseLocation("join(900..950,960..1000,1..40)", L)).toMatchObject({
      start: 900,
      end: 40,
      segments: [
        { start: 900, end: 950 },
        { start: 960, end: 1000 },
        { start: 1, end: 40 },
      ],
    });
  });

  it("< や > は partial", () => {
    expect(parseLocation("<700..>750", L)).toEqual({ start: 700, end: 750, strand: "+", partial: true });
  });

  it("1塩基と、塩基の間", () => {
    expect(parseLocation("5", L)).toEqual({ start: 5, end: 5, strand: "+" });
    expect(parseLocation("5^6", L)).toEqual({ start: 5, end: 5, strand: "+" });
  });

  it("空白や改行を含んでもよい", () => {
    expect(parseLocation("join(951..1000,\n 1..40)", L)).toMatchObject({ start: 951, end: 40 });
  });

  it("読めない位置はエラー", () => {
    expect(() => parseLocation("X00001.1:1..10", L)).toThrow(LocationError);
    expect(() => parseLocation("1..2000", L)).toThrow(LocationError);
    expect(() => parseLocation("abc", L)).toThrow(LocationError);
    expect(() => parseLocation("join(10..20,complement(30..40))", L)).toThrow(LocationError);
  });
});

describe("spanLength", () => {
  it("原点をまたがない・またぐ", () => {
    expect(spanLength({ start: 10, end: 99 }, L)).toBe(90);
    expect(spanLength({ start: 951, end: 40 }, L)).toBe(90);
  });
});
