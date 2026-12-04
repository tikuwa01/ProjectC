import { describe, expect, it } from "vitest";
import { loadAppData, MG1655_CHROMOSOME_ID } from "./data";

describe("loadAppData(アプリの入口)", () => {
  it("株3つと初期20遺伝子を読み、遺伝子の集まりから引ける", () => {
    const { strains, genes } = loadAppData();
    expect(strains.map((s) => s.id)).toEqual(["ecoli-k12-mg1655", "placeholder-1", "placeholder-2"]);
    expect(genes.size()).toBe(20);
    expect(genes.all(MG1655_CHROMOSOME_ID)).toHaveLength(20);
    expect(genes.findByLocusTag("b4143")?.symbol).toBe("groL");
  });
});
