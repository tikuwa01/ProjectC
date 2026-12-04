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
