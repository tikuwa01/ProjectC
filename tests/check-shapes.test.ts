import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { shapeSummary, shapeWarnings, type ShapeTable, type StrainShapeInput } from "../scripts/lib/shapes.js";

const table = JSON.parse(readFileSync("data/bacdive-cell-shapes.json", "utf8")) as ShapeTable;

describe("check-shapes", () => {
  it("実際の strains.json には警告がない", () => {
    const data = JSON.parse(readFileSync("data/strains.json", "utf8")) as { strains: StrainShapeInput[] };
    expect(shapeWarnings(data.strains, table)).toEqual([]);
  });

  it("未知の語と、型の食い違いを警告する。語がない・空は警告しない", () => {
    const strains: StrainShapeInput[] = [
      { id: "a", appearance: { shape: "rod", bacdiveCellShape: ["rod-shaped"] } },
      { id: "b", appearance: { shape: "rod", bacdiveCellShape: ["curved-shaped"] } },
      { id: "c", appearance: { shape: "rod", bacdiveCellShape: ["oval-shaped"] } },
      { id: "d", appearance: { shape: "coccus", bacdiveCellShape: [] } },
      { id: "e", appearance: { shape: "coccus" } },
    ];
    const w = shapeWarnings(strains, table);
    expect(w).toHaveLength(2);
    expect(w[0]).toMatch(/^b: 未知の語「curved-shaped」/);
    expect(w[1]).toMatch(/^c: 語「oval-shaped」は coccus/);
    expect(shapeSummary(strains, table)[2]).toContain("oval-shaped → coccus(暫定)");
    expect(shapeSummary(strains, table)[3]).toContain("BacDive に記録なし");
    expect(shapeSummary(strains, table)[4]).toContain("BacDive を見ていない");
  });
});
