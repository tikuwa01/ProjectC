import { describe, expect, it } from "vitest";
import type { ParsedGene } from "../scripts/lib/genbank.js";
import type { UniProtEntry } from "../scripts/lib/uniprot.js";
import { NOTE_NO_UNIPROT, verifyGene } from "../scripts/lib/verify.js";

const lineage = new Set([1, 562, 83333, 511145]);

const gene = (over: Partial<ParsedGene> = {}): ParsedGene => ({
  locusTag: "b4143",
  symbol: "groL",
  synonyms: ["ECK4137", "groEL", "mopA"],
  position: { start: 4371025, end: 4372671, strand: "+" },
  pseudo: false,
  product: "chaperonin GroEL",
  proteinId: "NP_418567.1",
  uniprotXrefs: ["P0A6F5"],
  ...over,
});

const entry = (over: Partial<UniProtEntry> = {}): UniProtEntry => ({
  accession: "P0A6F5",
  reviewed: true,
  taxonId: 83333,
  geneNames: ["groEL"],
  geneSynonyms: ["groL", "mopA"],
  orderedLocusNames: ["b4143", "JW4103"],
  ...over,
});

const run = (g: ParsedGene, e: UniProtEntry | null) => verifyGene(g, new Map(e ? [[e.accession, e]] : []), lineage);

describe("verifyGene", () => {
  it("(a)(b)(c) が合えば verified。主な名前の違い(groL / groEL)は注意だけ", () => {
    const v = run(gene(), entry());
    expect(v.status).toBe("verified");
    expect(v.gene.uniprotCheck).toBe("verified");
    expect(v.gene.positionCheck).toBe("verified");
    expect(v.nameMismatch).toBe(true);
    expect(v.gene.checkNotes.join()).toContain("主な遺伝子名が違います");
  });

  it("名前がどこでも一致しなくても、照合は失敗にしない", () => {
    const v = run(gene(), entry({ geneNames: ["xyz"], geneSynonyms: [] }));
    expect(v.status).toBe("verified");
    expect(v.nameMismatch).toBe(true);
  });

  it("名前が一致すれば注意なし", () => {
    const v = run(gene({ symbol: "groEL" }), entry());
    expect(v.nameMismatch).toBe(false);
    expect(v.gene.checkNotes).toEqual([]);
  });

  it("(a) UniProt に見つからない", () => {
    const v = run(gene(), null);
    expect(v.status).toBe("failed");
    expect(v.gene.uniprotCheck).toBe("unchecked");
  });

  it("(b) b番号が合わない(araB の誤りのような場合)", () => {
    const v = run(gene(), entry({ orderedLocusNames: ["b3752"] }));
    expect(v.status).toBe("failed");
    expect(v.gene.checkNotes.join()).toContain("(b)");
  });

  it("(c) 生物種が系統の外", () => {
    const v = run(gene(), entry({ taxonId: 9606 }));
    expect(v.status).toBe("failed");
    expect(v.gene.checkNotes.join()).toContain("(c)");
  });

  it("UniProt の番号がない遺伝子は no-uniprot(失敗ではない)", () => {
    const v = run(gene({ uniprotXrefs: [] }), null);
    expect(v.status).toBe("no-uniprot");
    expect(v.gene.uniprotId).toBeNull();
    expect(v.gene.uniprotCheck).toBe("unchecked");
    expect(v.gene.checkNotes).toEqual([NOTE_NO_UNIPROT]);
  });
});

describe("verifyGene: NCBI に名前がないとき UniProt の名前(Q-30)", () => {
  const sa = (over: Partial<ParsedGene> = {}) =>
    gene({ locusTag: "SAOUHSC_00001", symbol: null, synonyms: [], uniprotXrefs: ["Q2G2X1"], ...over });
  const saEntry = (over: Partial<UniProtEntry> = {}) =>
    entry({
      accession: "Q2G2X1",
      geneNames: ["dnaA"],
      geneSynonyms: [],
      orderedLocusNames: ["SAOUHSC_00001"],
      ...over,
    });
  const go = (g: ParsedGene, e: UniProtEntry, fallback: boolean) =>
    verifyGene(g, new Map([[e.accession, e]]), lineage, { uniprotSymbolFallback: fallback });

  it("株の設定があり、照合済みなら UniProt の主な名前を symbol にし、出どころを残す", () => {
    const v = go(sa(), saEntry(), true);
    expect(v.status).toBe("verified");
    expect(v.gene.symbol).toBe("dnaA");
    expect(v.gene.symbolSource).toBe("uniprot");
    // 「名前が一致しない」の注意ではなく、出どころのメモにする
    expect(v.nameMismatch).toBe(false);
    expect(v.gene.checkNotes).toEqual(["名前は UniProt から(NCBI に遺伝子名がないため。UniProt: dnaA)"]);
  });

  it("NCBI に名前があれば NCBI の名前のまま(出どころは書かない)", () => {
    const v = go(sa({ symbol: "dnaA1" }), saEntry(), true);
    expect(v.gene.symbol).toBe("dnaA1");
    expect(v.gene).not.toHaveProperty("symbolSource");
  });

  it("株の設定がなければ今までどおり(名前なし)", () => {
    const v = go(sa(), saEntry(), false);
    expect(v.gene.symbol).toBeNull();
    expect(v.gene).not.toHaveProperty("symbolSource");
  });

  it("照合に失敗したら UniProt の名前は使わない", () => {
    const v = go(sa(), saEntry({ orderedLocusNames: ["SAOUHSC_09999"] }), true);
    expect(v.status).toBe("failed");
    expect(v.gene.symbol).toBeNull();
    expect(v.gene).not.toHaveProperty("symbolSource");
  });

  it("UniProt にも名前がなければ名前なし(地図では番号)", () => {
    const v = go(sa(), saEntry({ geneNames: [] }), true);
    expect(v.gene.symbol).toBeNull();
    expect(v.gene).not.toHaveProperty("symbolSource");
  });

  it("UniProt の項目がない遺伝子は名前なし", () => {
    const v = verifyGene(sa({ uniprotXrefs: [] }), new Map(), lineage, { uniprotSymbolFallback: true });
    expect(v.status).toBe("no-uniprot");
    expect(v.gene.symbol).toBeNull();
  });
});
