import { describe, expect, it } from "vitest";
import { shapesData } from "./fixtures.test-util";
import { DataError, parseStrains } from "./load";
import { HALO, SHAPE_TYPES } from "./shapes";

const strain = (appearance: Record<string, unknown>) => ({
  id: "x",
  scientificName: "X",
  strainName: "x",
  displayName: "X",
  displayOrder: 1,
  available: true,
  appearance: { shapeSource: "架空", shapeCheck: "unchecked", fill: "#ffffff", stroke: "#000000", ...appearance },
  replicons: [{ id: "x:chr", kind: "chromosome", name: "染色体", length: 1000, circular: true, present: true }],
});

describe("型の表(SPEC.md 4章、段階 (2))", () => {
  it("vibrio は体に沿う環、spiral は円の環 + 座布団。ringScale はどの型も 1", () => {
    expect(SHAPE_TYPES.vibrio).toMatchObject({ ringMode: "body", tube: true, halo: false, ringScale: 1 });
    expect(SHAPE_TYPES.spiral).toMatchObject({ ringMode: "circle", tube: true, halo: true, ringScale: 1 });
    expect(SHAPE_TYPES.rod).toMatchObject({ ringMode: "circle", tube: false, halo: false, ringScale: 1 });
    expect(SHAPE_TYPES.coccus).toMatchObject({ ringMode: "circle", tube: false, halo: false, ringScale: 1 });
    expect(HALO).toEqual({ factor: 1.04, px: 2 });
  });
});

describe("shapeParams の読み込み(SPEC.md 7章)", () => {
  it("型に合う名前・範囲の中の数は読める。書かないときは持たない", () => {
    const [v] = parseStrains([strain({ shape: "vibrio", shapeParams: { aspect: 2.5, bend: 140 } })]);
    expect(v!.appearance!.shapeParams).toEqual({ aspect: 2.5, bend: 140 });
    const [s] = parseStrains([strain({ shape: "spiral", shapeParams: { aspect: 14, waves: 1, amplitude: 0.5 } })]);
    expect(s!.appearance!.shapeParams).toEqual({ aspect: 14, waves: 1, amplitude: 0.5 });
    const [n] = parseStrains([strain({ shape: "vibrio" })]);
    expect(n!.appearance).not.toHaveProperty("shapeParams");
  });
  it("型に合わない名前・範囲外・数でないもの・rod と coccus に書いたものはエラー", () => {
    const bad = (shape: string, shapeParams: unknown, re: RegExp) =>
      expect(() => parseStrains([strain({ shape, shapeParams })])).toThrow(re);
    bad("vibrio", { waves: 2 }, /shapeParams\.waves: vibrio にはない名前/);
    bad("spiral", { bend: 80 }, /shapeParams\.bend: spiral にはない名前/);
    bad("vibrio", { aspect: 6.01 }, /shapeParams\.aspect: 2\.5〜6 の数/);
    bad("vibrio", { bend: 29 }, /30〜140/);
    bad("spiral", { amplitude: "1" }, /0\.5〜1\.5/);
    bad("spiral", { waves: Number.NaN }, /1〜4/);
    bad("rod", { aspect: 3 }, /rod には書けません/);
    bad("coccus", {}, /coccus には書けません/);
    bad("vibrio", [1], /オブジェクトではありません/);
    expect(() => parseStrains([strain({ shape: "cone" })])).toThrow(DataError);
  });
  it("確かめ用の架空の7株(tests/fixtures/shapes.json)が読める", () => {
    const { strains, genes } = shapesData();
    expect(strains.map((s) => s.appearance!.shape)).toEqual([
      "vibrio",
      "vibrio",
      "spiral",
      "spiral",
      "vibrio",
      "rod",
      "coccus",
    ]);
    expect(strains.every((s) => s.id.startsWith("test-fictional-shape-") && s.displayName.startsWith("架空の"))).toBe(
      true,
    );
    expect(genes.length).toBe(140);
  });
});
