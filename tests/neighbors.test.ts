import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { formatNeighbors, neighborsProblem, toNeighborRows } from "../scripts/lib/neighbors.js";
import type { GeneratedGene } from "../scripts/lib/verify.js";

const gene = (locusTag: string, start: number, extra: Partial<GeneratedGene> = {}): GeneratedGene => ({
  locusTag,
  symbol: `s${locusTag}`,
  synonyms: ["ECK1"],
  start,
  end: start + 99,
  strand: "-",
  pseudo: false,
  product: "secret product",
  proteinId: "NP_1",
  uniprotId: "P00001",
  uniprotCheck: "verified",
  positionCheck: "verified",
  checkNotes: ["check memo"],
  ...extra,
});
const META = { accession: "NC_X", length: 10000, source: "NC_X / 2026-12-03" };

describe("周辺の遺伝子の軽いファイル", () => {
  it("b番号・名前・位置・鎖だけを、start の順に並べる(名前がなければ b番号)", () => {
    const rows = toNeighborRows([gene("b2", 500), gene("b1", 100, { symbol: null, strand: "+" })]);
    expect(rows).toEqual([
      ["b1", "b1", 100, 199, "+"],
      ["b2", "sb2", 500, 599, "-"],
    ]);
  });

  it("説明・UniProt ID・照合メモを入れない。同じ入力からは同じ文字列", () => {
    const genes = [gene("b1", 100), gene("b2", 500)];
    const a = formatNeighbors(META, genes);
    expect(a).toBe(formatNeighbors(META, [...genes].reverse()));
    for (const w of ["secret product", "P00001", "NP_1", "ECK1", "check memo", "uniprot", "product"])
      expect(a).not.toContain(w);
    expect(neighborsProblem(a)).toBeNull();
  });

  it("形が違うものを見つける", () => {
    expect(neighborsProblem("{")).not.toBeNull();
    const ok = JSON.parse(formatNeighbors(META, [gene("b1", 100)]));
    expect(neighborsProblem(JSON.stringify({ ...ok, extra: 1 }))).not.toBeNull();
    expect(neighborsProblem(JSON.stringify({ ...ok, meta: { ...ok.meta, product: "x" } }))).not.toBeNull();
    expect(neighborsProblem(JSON.stringify({ ...ok, genes: [["b1", "x", 1, 2, "+", "product"]] }))).not.toBeNull();
    expect(neighborsProblem(JSON.stringify({ ...ok, genes: [{ locusTag: "b1" }] }))).not.toBeNull();
  });

  it("UniProt から取った名前の行だけ6つ目に uniprot を置き、fields を6つにする(Q-30)", () => {
    const genes = [gene("b1", 100), gene("b2", 500, { symbol: "dnaA", symbolSource: "uniprot" })];
    expect(toNeighborRows(genes)).toEqual([
      ["b1", "sb1", 100, 199, "-"],
      ["b2", "dnaA", 500, 599, "-", "uniprot"],
    ]);
    const text = formatNeighbors(META, genes);
    const doc = JSON.parse(text);
    expect(doc.meta.fields).toEqual(["locusTag", "symbol", "start", "end", "strand", "symbolSource"]);
    expect(neighborsProblem(text)).toBeNull();
    // UniProt の名前がない株は5つの形のまま
    expect(JSON.parse(formatNeighbors(META, [gene("b1", 100)])).meta.fields).toHaveLength(5);
    // 6つ目に uniprot 以外、または5つの形の fields で6つの行は許さない
    expect(neighborsProblem(JSON.stringify({ ...doc, genes: [["b1", "x", 1, 2, "+", "x"]] }))).not.toBeNull();
    const five = JSON.parse(formatNeighbors(META, [gene("b1", 100)]));
    expect(neighborsProblem(JSON.stringify({ ...five, genes: [["b1", "x", 1, 2, "+", "uniprot"]] }))).not.toBeNull();
  });

  it("コミットしてあるファイルは決まりどおりの形", async () => {
    const content = await readFile("public/neighbors/NC_000913.3.json", "utf8");
    expect(neighborsProblem(content)).toBeNull();
    expect(JSON.parse(content).genes.length).toBe(4651);
  });
});
