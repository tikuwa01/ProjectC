// data/strains.json の中身を、取得済みの生成ファイルと突き合わせる(アプリは生成ファイルを読まない)。

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const strains = JSON.parse(readFileSync("data/strains.json", "utf8")) as {
  strains: {
    id: string;
    available: boolean;
    scientificName?: string | null;
    replicons: { id: string; length: number | null; present: boolean; refSeqAccession?: string | null }[];
  }[];
};
const generated = JSON.parse(readFileSync("data/generated/NC_000913.3.genes.json", "utf8")) as {
  meta: { accession: string; length: number; circular: boolean };
};

describe("data/strains.json", () => {
  it("MG1655 の染色体の長さが、生成ファイル(NC_000913.3)の meta.length と一致する", () => {
    const chr = strains.strains
      .find((s) => s.id === "ecoli-k12-mg1655")!
      .replicons.find((r) => r.id === "ecoli-k12-mg1655:chr")!;
    expect(chr.refSeqAccession).toBe(generated.meta.accession);
    expect(chr.length).toBe(generated.meta.length);
    expect(generated.meta.circular).toBe(true);
  });

  it("MG1655 のプラスミドは枠だけ(present: false)。準備中の枠はもうない(P5-2 の3株が入ったので外した。2026-12-08)", () => {
    const mg = strains.strains.find((s) => s.id === "ecoli-k12-mg1655")!;
    expect(mg.replicons.filter((r) => !r.present)).toHaveLength(1);
    // 準備中の枠(名前のない株)
    expect(strains.strains.filter((s) => !s.available && s.scientificName === null)).toEqual([]);
  });

  // P5-2(2026-12-08): PCC 7942 は染色体と pANL の2本(pANS は入れない)
  it("PCC 7942 の DNA 分子2本の番号・長さ・環状が、生成ファイルの meta と一致する", () => {
    const s = strains.strains.find((x) => x.id === "synechococcus-pcc7942")!;
    expect(s.available).toBe(true);
    expect(s.replicons.map((r) => [r.id, r.refSeqAccession, r.length])).toEqual([
      ["synechococcus-pcc7942:chr", "NC_007604.1", 2695903],
      ["synechococcus-pcc7942:pANL", "NC_007595.1", 46366],
    ]);
    for (const r of s.replicons) {
      const meta = (
        JSON.parse(readFileSync(`data/generated/${r.refSeqAccession}.genes.json`, "utf8")) as {
          meta: { accession: string; length: number; circular: boolean };
        }
      ).meta;
      expect(r.length).toBe(meta.length);
      expect(meta.circular).toBe(true);
    }
  });

  // Q-18(2026-12-04): 第2株の DNA 分子5本。長さ・環状を、取得した生成ファイルと突き合わせる
  it("PCC 6803 の DNA 分子5本の番号・長さ・環状が、生成ファイルの meta と一致する", () => {
    const syn = strains.strains.find((s) => s.id === "synechocystis-pcc6803")!;
    expect(syn.available).toBe(true);
    const present = syn.replicons.filter((r) => r.present);
    expect(present.map((r) => r.refSeqAccession)).toEqual([
      "NC_000911.1",
      "NC_005229.1",
      "NC_005232.1",
      "NC_005230.1",
      "NC_005231.1",
    ]);
    for (const r of present) {
      const meta = (
        JSON.parse(readFileSync(`data/generated/${r.refSeqAccession}.genes.json`, "utf8")) as {
          meta: { accession: string; length: number; circular: boolean };
        }
      ).meta;
      expect(meta.accession).toBe(r.refSeqAccession);
      expect(r.length).toBe(meta.length);
      expect(meta.circular).toBe(true);
    }
  });
});
