import { describe, expect, it } from "vitest";
import { DataError, parseGenes, parseStrains } from "./load";
import { fictionalData, realData } from "./fixtures.test-util";
import type { Replicon } from "./types";

const chr: Replicon = {
  id: "s:chr",
  kind: "chromosome",
  name: "染色体",
  length: 1000,
  circular: true,
  present: true,
  refSeqAccession: null,
};
const absent: Replicon = { ...chr, id: "s:plasmid", kind: "plasmid", length: null, present: false };
const gene = (over: Record<string, unknown> = {}) => ({
  symbol: "abcA",
  origin: "initial",
  uniprotCheck: "unchecked",
  position: { start: 10, end: 20, strand: "+" },
  ...over,
});

describe("本物のデータ", () => {
  it("株は MG1655、PCC 6803、B. subtilis 168、S. aureus NCTC 8325、S. elongatus PCC 7942(公開前)、準備中の枠1つ、displayOrder の順(Q-18)", () => {
    const { strains } = realData();
    expect(strains.map((s) => [s.id, s.available])).toEqual([
      ["ecoli-k12-mg1655", true],
      ["synechocystis-pcc6803", true],
      ["bsubtilis-168", true],
      ["saureus-nctc8325", true],
      ["synechococcus-pcc7942", false],
      ["placeholder-2", false],
    ]);
    expect(strains[0]!.locusTagLabel).toBe("b番号");
    expect(strains[1]!.locusTagLabel).toBe("遺伝子番号(Kazusa)");
    expect(strains[1]!.replicons.map((r) => r.name)).toEqual(["染色体", "pSYSM", "pSYSX", "pSYSA", "pSYSG"]);
    expect(strains[2]!.shortName).toBe("Bsu 168");
    expect(strains[3]!.shortName).toBe("Sau 8325");
    expect(strains[4]!.shortName).toBe("PCC 7942");
    expect(strains[4]!.replicons.map((r) => r.name)).toEqual(["染色体", "pANL"]);
    expect(strains[5]!.displayName).toBe("準備中");
    expect(strains[5]!.replicons).toEqual([]);
  });

  it("MG1655 の初期20遺伝子が染色体に入り、id は init:<symbol>", () => {
    const all = realData().genes;
    expect(all).toHaveLength(40);
    const genes = all.filter((g) => g.repliconId === "ecoli-k12-mg1655:chr");
    expect(genes).toHaveLength(20);
    expect(all.every((g) => g.position !== null && g.origin === "initial")).toBe(true);
    const lacZ = genes.find((g) => g.symbol === "lacZ")!;
    expect(lacZ).toMatchObject({ id: "init:lacZ", locusTag: "b0344", origin: "initial", uniprotId: "P00722" });
    expect(lacZ.position).toEqual({ start: 363231, end: 366305, strand: "-" });
  });

  it("PCC 6803 の初期遺伝子は repliconId・refSeqLocusTag を持ち、id は株ごとに分かれる(Q-18)", () => {
    const recD2 = realData().genes.find((g) => g.locusTag === "sll7106")!;
    expect(recD2).toMatchObject({
      id: "init:synechocystis-pcc6803:recD2",
      repliconId: "synechocystis-pcc6803:pSYSA",
      refSeqLocusTag: "SGL_RS00625",
      uniprotCheck: "verified",
    });
  });

  it("架空データが読める(3本の DNA 分子、11遺伝子)", () => {
    const { strain, genes } = fictionalData();
    expect(strain.replicons.map((r) => r.length)).toEqual([1_000_000, 100_000, 5_000]);
    expect(genes).toHaveLength(11);
  });
});

describe("合わないデータはエラーにする", () => {
  it("範囲外の座標", () => {
    expect(() =>
      parseGenes([gene({ position: { start: 10, end: 1001, strand: "+" } })], [chr], { defaultRepliconId: chr.id }),
    ).toThrow(/遺伝子 abcA\.position\.end: 1〜1000 の範囲外/);
    expect(() =>
      parseGenes([gene({ position: { start: 0, end: 5, strand: "+" } })], [chr], { defaultRepliconId: chr.id }),
    ).toThrow(DataError);
  });

  it("存在しない DNA 分子", () => {
    expect(() => parseGenes([gene({ repliconId: "nope" })], [chr])).toThrow(/存在しない DNA 分子です\(nope\)/);
  });

  it("present: false の DNA 分子への遺伝子", () => {
    expect(() => parseGenes([gene({ repliconId: absent.id })], [chr, absent])).toThrow(/present ではありません/);
  });

  it("repliconId も defaultRepliconId もない", () => {
    expect(() => parseGenes([gene()], [chr])).toThrow(/repliconId/);
  });

  it("origin が不正", () => {
    expect(() => parseGenes([gene({ origin: "other" })], [chr], { defaultRepliconId: chr.id })).toThrow(/origin/);
  });

  it("neighbor は説明・タグ・照合状態なしで読める", () => {
    const [g] = parseGenes(
      [{ symbol: "nbrA", origin: "neighbor", id: "nbr:1", position: { start: 1, end: 5, strand: "-" } }],
      [chr],
      {
        defaultRepliconId: chr.id,
      },
    );
    expect(g).toEqual({
      id: "nbr:1",
      repliconId: chr.id,
      symbol: "nbrA",
      locusTag: null,
      refSeqLocusTag: null,
      synonyms: [],
      position: { start: 1, end: 5, strand: "-" },
      origin: "neighbor",
    });
  });

  it("available な株に present な DNA 分子がない", () => {
    const s = {
      id: "x",
      scientificName: "A b",
      strainName: "c",
      displayName: "x",
      displayOrder: 1,
      available: true,
      replicons: [{ ...absent }],
    };
    expect(() => parseStrains([s])).toThrow(/present な DNA 分子が1本以上必要/);
  });

  it("present なのに長さがない", () => {
    const s = { id: "x", displayName: "x", displayOrder: 1, available: false, replicons: [{ ...chr, length: null }] };
    expect(() => parseStrains([s])).toThrow(/present なら 1 以上の長さが必要/);
  });

  it("id の重複", () => {
    const s = (id: string) => ({ id, displayName: "準備中", displayOrder: 1, available: false, replicons: [] });
    expect(() => parseStrains([s("a"), s("a")])).toThrow(/重複/);
  });
});
