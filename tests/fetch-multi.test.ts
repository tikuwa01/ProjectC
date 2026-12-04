// 第2株(Q-18、DESIGN.md 7.10)で広げた取得スクリプトの部分: Kazusa の番号、道 B の照合、DNA 分子ごとの人のデータ。

import { describe, expect, it } from "vitest";
import { applyToCuratedByReplicon, type CuratedSource } from "../scripts/lib/curated.js";
import { extractGenes, parseGenBank } from "../scripts/lib/genbank.js";
import type { UniProtEntry } from "../scripts/lib/uniprot.js";
import { nextLink } from "../scripts/lib/uniprot.js";
import { NOTE_NO_UNIPROT_OLN, verifyGene, xrefsByOrderedLocus, type GeneratedGene } from "../scripts/lib/verify.js";

/** PCC 6803 の pSYSA に似せた小さな GenBank(原点をまたぐ recD2 を含む) */
const GB = `LOCUS       TEST6803A                400 bp    DNA     circular CON 01-JAN-2026
VERSION     TEST6803A.1
FEATURES             Location/Qualifiers
     source          1..400
                     /db_xref="taxon:1148"
     gene            complement(join(380..400,1..20))
                     /gene="recD2"
                     /locus_tag="SGL_RS00625"
                     /old_locus_tag="sll7106"
     CDS             complement(join(380..400,1..20))
                     /locus_tag="SGL_RS00625"
                     /old_locus_tag="sll7106"
                     /product="SF1B family DNA helicase RecD2"
     gene            50..100
                     /gene="cas1"
                     /locus_tag="SGL_RS00965"
                     /old_locus_tag="slr7071"
     gene            150..200
                     /gene="cas1"
                     /locus_tag="SGL_RS01060"
                     /old_locus_tag="slr7092"
     gene            250..300
                     /gene="nuoB"
                     /locus_tag="SGL_RS01280"
                     /old_locus_tag="ndhK2"
     gene            320..340
                     /locus_tag="SGL_RS09999"
ORIGIN
//
`;

describe("extractGenes(old_locus_tag を使う株)", () => {
  const rec = parseGenBank(GB);
  const { genes, warnings } = extractGenes(rec, { locusTagSource: "old_locus_tag" });
  const by = (t: string) => genes.find((g) => g.locusTag === t)!;

  it("Kazusa の番号を locusTag にし、RefSeq の番号を refSeqLocusTag に残す", () => {
    expect(by("slr7071").refSeqLocusTag).toBe("SGL_RS00965");
    expect(by("slr7092").symbol).toBe("cas1");
  });

  it("原点をまたぐ遺伝子(recD2)は start > end、マイナス鎖", () => {
    expect(by("sll7106").position).toMatchObject({ start: 380, end: 20, strand: "-" });
    expect(by("sll7106").product).toBe("SF1B family DNA helicase RecD2");
  });

  it("番号の形でない old_locus_tag や、old_locus_tag がない遺伝子は RefSeq の番号を使う", () => {
    expect(by("SGL_RS01280").symbol).toBe("nuoB");
    expect(by("SGL_RS01280").refSeqLocusTag).toBeUndefined();
    expect(by("SGL_RS09999").refSeqLocusTag).toBeUndefined();
    expect(warnings.join()).toContain("ndhK2");
  });

  it("locus_tag を使う株(既定)では今までどおり", () => {
    const plain = extractGenes(rec).genes;
    expect(plain.map((g) => g.locusTag)).toContain("SGL_RS00965");
    expect(plain.every((g) => g.refSeqLocusTag === undefined)).toBe(true);
  });
});

const entry = (over: Partial<UniProtEntry>): UniProtEntry => ({
  accession: "Q6ZEC7",
  reviewed: false,
  taxonId: 1111708,
  geneNames: [],
  geneSynonyms: [],
  orderedLocusNames: ["slr7071"],
  ...over,
});

describe("照合の道 B(UniProt の Ordered locus names で引く)", () => {
  const entries = [
    entry({}),
    entry({ accession: "P11111", reviewed: true, orderedLocusNames: ["sll0001"] }),
    entry({ accession: "Q99999", reviewed: false, orderedLocusNames: ["sll0001"] }),
    entry({ accession: "P22222", reviewed: true, orderedLocusNames: ["sll0002"] }),
    entry({ accession: "P33333", reviewed: true, orderedLocusNames: ["sll0002"] }),
  ];
  const { xrefs, ambiguous } = xrefsByOrderedLocus(entries);
  const map = new Map(entries.map((e) => [e.accession, e]));
  const rec = parseGenBank(GB);
  const cas1 = extractGenes(rec, { locusTagSource: "old_locus_tag" }).genes.find((g) => g.locusTag === "slr7071")!;
  const subStrainOk = (t: number) => t === 1148 || t === 1111708;

  it("番号ごとの候補は reviewed を先に。reviewed が2つ以上なら ambiguous", () => {
    expect(xrefs.get("sll0001")).toEqual(["P11111", "Q99999"]);
    expect(ambiguous.has("sll0002")).toBe(true);
    expect(ambiguous.has("sll0001")).toBe(false);
  });

  it("亜株の生物(1111708)を許す判断で verified", () => {
    const v = verifyGene({ ...cas1, uniprotXrefs: xrefs.get("slr7071")! }, map, subStrainOk, {
      source: "uniprot-oln",
    });
    expect(v.status).toBe("verified");
    expect(v.gene.uniprotId).toBe("Q6ZEC7");
    expect(v.gene.refSeqLocusTag).toBe("SGL_RS00965");
  });

  it("種(1148)とその祖先だけの判断では、亜株の項目は (c) で失敗", () => {
    const v = verifyGene({ ...cas1, uniprotXrefs: ["Q6ZEC7"] }, map, new Set([1, 1148]), { source: "uniprot-oln" });
    expect(v.status).toBe("failed");
    expect(v.gene.checkNotes.join()).toContain("(c)");
  });

  it("候補がなければ「対応なし」(道 B の文言)、reviewed が2つ以上なら失敗", () => {
    expect(
      verifyGene({ ...cas1, uniprotXrefs: [] }, map, subStrainOk, { source: "uniprot-oln" }).gene.checkNotes,
    ).toEqual([NOTE_NO_UNIPROT_OLN]);
    const amb = verifyGene({ ...cas1, locusTag: "sll0002", uniprotXrefs: xrefs.get("sll0002")! }, map, subStrainOk, {
      source: "uniprot-oln",
      ambiguous: true,
    });
    expect(amb.status).toBe("failed");
  });

  it("次のページの URL を Link ヘッダーから読む", () => {
    expect(nextLink('<https://rest.uniprot.org/uniprotkb/search?cursor=abc>; rel="next"')).toBe(
      "https://rest.uniprot.org/uniprotkb/search?cursor=abc",
    );
    expect(nextLink(null)).toBeNull();
  });
});

const gen = (over: Partial<GeneratedGene>): GeneratedGene => ({
  locusTag: "slr7071",
  refSeqLocusTag: "SGL_RS00965",
  symbol: "cas1",
  synonyms: [],
  start: 50,
  end: 100,
  strand: "+",
  pseudo: false,
  product: null,
  proteinId: null,
  uniprotId: "Q6ZEC7",
  uniprotCheck: "verified",
  positionCheck: "verified",
  checkNotes: [],
  ...over,
});

describe("applyToCuratedByReplicon", () => {
  const sources = new Map<string, CuratedSource>([
    [
      "s:pSYSA",
      {
        generated: [gen({}), gen({ locusTag: "slr7092", refSeqLocusTag: "SGL_RS01060", uniprotId: "Q6ZEA6" })],
        failedTags: new Set(),
        positionSource: "TEST6803A.1 / 2026-12-04",
      },
    ],
    [
      "s:chr",
      {
        generated: [gen({ locusTag: "slr0417", refSeqLocusTag: "SGL_RS14415", symbol: "gyrA", uniprotId: "Q55738" })],
        failedTags: new Set(),
        positionSource: "CHR.1 / 2026-12-04",
      },
    ],
  ]);

  it("repliconId の DNA 分子の中で結びつけ、refSeqLocusTag と出典を書き込む", () => {
    const r = applyToCuratedByReplicon(
      {
        genes: [
          { symbol: "cas1", repliconId: "s:pSYSA", locusTag: "slr7071", uniprotId: "Q6ZEC7" },
          { symbol: "gyrA", repliconId: "s:chr", uniprotId: "Q55738" },
        ],
      },
      sources,
    );
    expect(r.failures).toEqual([]);
    expect(r.doc.genes[0]).toMatchObject({ refSeqLocusTag: "SGL_RS00965", positionSource: "TEST6803A.1 / 2026-12-04" });
    expect(r.doc.genes[1]).toMatchObject({ locusTag: "slr0417", positionSource: "CHR.1 / 2026-12-04" });
  });

  it("同じ名前が2つあれば番号なしでは失敗。repliconId がない・違う DNA 分子なら失敗", () => {
    const r = applyToCuratedByReplicon(
      {
        genes: [
          { symbol: "cas1", repliconId: "s:pSYSA", uniprotId: "Q6ZEC7" },
          { symbol: "gyrA", uniprotId: "Q55738" },
          { symbol: "gyrA", repliconId: "s:pSYSA", uniprotId: "Q55738" },
        ],
      },
      sources,
    );
    expect(r.failures).toHaveLength(3);
  });
});
