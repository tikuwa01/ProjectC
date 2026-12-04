// data/strains.json の中身を、取得済みの生成ファイルと突き合わせる(アプリは生成ファイルを読まない)。

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const strains = JSON.parse(readFileSync("data/strains.json", "utf8")) as {
  strains: {
    id: string;
    available: boolean;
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

  it("MG1655 のプラスミドは枠だけ(present: false)、準備中の枠は2つで DNA 分子なし", () => {
    const mg = strains.strains.find((s) => s.id === "ecoli-k12-mg1655")!;
    expect(mg.replicons.filter((r) => !r.present)).toHaveLength(1);
    const placeholders = strains.strains.filter((s) => !s.available);
    expect(placeholders).toHaveLength(2);
    expect(placeholders.every((s) => s.replicons.length === 0)).toBe(true);
  });
});
