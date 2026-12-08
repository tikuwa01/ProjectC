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

  it("MG1655 のプラスミドは枠だけ(present: false)、準備中の枠は1つで DNA 分子なし", () => {
    const mg = strains.strains.find((s) => s.id === "ecoli-k12-mg1655")!;
    expect(mg.replicons.filter((r) => !r.present)).toHaveLength(1);
    // 準備中の枠(名前のない株)。データを足している途中の株(available: false)は除く
    const placeholders = strains.strains.filter((s) => !s.available && s.scientificName === null);
    expect(placeholders).toHaveLength(1);
    expect(placeholders.every((s) => s.replicons.length === 0)).toBe(true);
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
