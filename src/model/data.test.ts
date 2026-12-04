import { describe, expect, it } from "vitest";
import { loadAppData, MG1655_CHROMOSOME_ID } from "./data";

describe("loadAppData(アプリの入口)", () => {
  it("株3つ(MG1655、PCC 6803、準備中1つ)と、初期遺伝子 20 + 20 を読む", () => {
    const { strains, genes } = loadAppData();
    expect(strains.map((s) => s.id)).toEqual(["ecoli-k12-mg1655", "synechocystis-pcc6803", "placeholder-2"]);
    expect(genes.size()).toBe(40);
    expect(genes.all(MG1655_CHROMOSOME_ID)).toHaveLength(20);
    expect(genes.findByLocusTag("b4143")?.symbol).toBe("groL");
  });

  it("PCC 6803: 染色体16・プラスミド4本に1個ずつ。Kazusa の番号と RefSeq の番号で引ける(Q-18)", () => {
    const { genes } = loadAppData();
    const n = (r: string) => genes.all(`synechocystis-pcc6803:${r}`).length;
    expect([n("chr"), n("pSYSM"), n("pSYSX"), n("pSYSA"), n("pSYSG")]).toEqual([16, 1, 1, 1, 1]);
    const recD2 = genes.findByLocusTag("sll7106")!;
    expect(recD2.symbol).toBe("recD2");
    expect(recD2.position).toEqual({ start: 101524, end: 85, strand: "-" });
    expect(genes.findByLocusTag("SGL_RS00625")).toBe(recD2);
    expect(genes.findByLocusTag("SLL7106")).toBe(recD2);
    // MG1655 と同じ名前の遺伝子は、id が株ごとに分かれる
    expect(genes.findByLocusTag("slr0417")!.id).not.toBe(genes.findByLocusTag("b2231")!.id);
  });
});
