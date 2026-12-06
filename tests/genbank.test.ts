import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { extractGenes, parseGenBank } from "../scripts/lib/genbank.js";

const text = readFileSync(new URL("./fixtures/mini.gb", import.meta.url), "utf8");

describe("parseGenBank", () => {
  const rec = parseGenBank(text);

  it("見出しを読む", () => {
    expect(rec.accession).toBe("TEST000001.1");
    expect(rec.length).toBe(1000);
    expect(rec.circular).toBe(true);
    expect(rec.taxonId).toBe(511145);
  });

  it("修飾子の続き行をつなぐ", () => {
    const cds = rec.features.find((f) => f.key === "CDS");
    expect(cds?.qualifiers.get("product")).toEqual(["first protein with a long name"]);
    expect(cds?.qualifiers.get("translation")).toEqual(["MKVLLA"]);
  });

  it("LOCUS がなければエラー", () => {
    expect(() => parseGenBank("hello")).toThrow();
  });
});

describe("extractGenes", () => {
  const { genes, warnings } = extractGenes(parseGenBank(text));
  const by = (tag: string) => genes.find((g) => g.locusTag === tag)!;

  it("gene を start の順に並べる", () => {
    expect(genes.map((g) => g.locusTag)).toEqual(["b0001", "b0002", "b0003", "b0004", "b0005", "b0006", "b0007"]);
    expect(warnings).toEqual([]);
  });

  it("CDS の情報を b番号で結びつける", () => {
    expect(by("b0001")).toEqual({
      locusTag: "b0001",
      symbol: "aaaA",
      synonyms: ["ECK0001", "aaaX"],
      position: { start: 10, end: 99, strand: "+" },
      pseudo: false,
      product: "first protein with a long name",
      proteinId: "NP_000001.1",
      uniprotXrefs: ["P00001"],
    });
    expect(by("b0002").position).toEqual({ start: 200, end: 299, strand: "-" });
  });

  it("位置は gene の項目から取る(CDS の join ではなく)", () => {
    expect(by("b0003").position).toEqual({ start: 300, end: 420, strand: "+" });
  });

  it("pseudo、RNA 遺伝子、partial、位置の続き行と原点またぎ", () => {
    expect(by("b0004").pseudo).toBe(true);
    expect(by("b0005").uniprotXrefs).toEqual([]);
    expect(by("b0005").product).toBe("16S ribosomal RNA"); // RNA の領域の産物名
    expect(by("b0004").product).toBeNull();
    expect(by("b0006").position.partial).toBe(true);
    expect(by("b0007").position).toEqual({ start: 951, end: 40, strand: "+" });
  });
});
