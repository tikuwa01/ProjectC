import { describe, expect, it } from "vitest";
import strainsJson from "../../data/strains.json";
import mg1655Json from "../../data/genes_initial.json";
import pccJson from "../../data/genes_initial.synechocystis-pcc6803.json";
import { initialFileStrainId, initialGenes, loadAppData, MG1655_CHROMOSOME_ID } from "./data";
import { parseGenes, parseStrains } from "./load";

describe("loadAppData(アプリの入口)", () => {
  it("株6つ(MG1655、PCC 6803、B. subtilis 168、S. aureus NCTC 8325、S. elongatus PCC 7942、準備中1つ)と、初期遺伝子 20 + 20 を読む", () => {
    const { strains, genes } = loadAppData();
    expect(strains.map((s) => s.id)).toEqual([
      "ecoli-k12-mg1655",
      "synechocystis-pcc6803",
      "bsubtilis-168",
      "saureus-nctc8325",
      "synechococcus-pcc7942",
      "placeholder-2",
    ]);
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

describe("initialGenes(初期データのファイル → 遺伝子。P5-1)", () => {
  const strains = parseStrains(strainsJson);
  const replicons = strains.flatMap((s) => s.replicons);

  it("2株の遺伝子の id は、名前で読んでいたときと1つも変わらない(URL に出るため)", () => {
    const before = [
      ...parseGenes(mg1655Json, replicons, { defaultRepliconId: MG1655_CHROMOSOME_ID }),
      ...parseGenes(pccJson, replicons, { idPrefix: "init:synechocystis-pcc6803:" }),
    ];
    const after = initialGenes(
      {
        "../../data/genes_initial.json": mg1655Json,
        "../../data/genes_initial.synechocystis-pcc6803.json": pccJson,
      },
      strains,
    );
    const key = (g: { id: string; repliconId: string }) => `${g.id}@${g.repliconId}`;
    expect(after.map(key).sort()).toEqual(before.map(key).sort());
  });

  it("名前に株の id があるファイルは、その株に当て、repliconId がなければその株の染色体に置く", () => {
    const one = {
      genes: [
        {
          symbol: "dnaA",
          origin: "initial",
          roleTags: ["DNA複製"],
          uniprotCheck: "unchecked",
          position: { start: 1, end: 10, strand: "+" },
        },
      ],
    };
    const g = initialGenes({ "x/genes_initial.synechocystis-pcc6803.json": one }, strains);
    expect(g.map((x) => [x.id, x.repliconId])).toEqual([
      ["init:synechocystis-pcc6803:dnaA", "synechocystis-pcc6803:chr"],
    ]);
  });

  it("strains.json にない株のファイルは止める。ほかの株の DNA 分子も指せない", () => {
    expect(() => initialGenes({ "x/genes_initial.no-such-strain.json": { genes: [] } }, strains)).toThrow(
      /no-such-strain/,
    );
    const other = {
      genes: [
        {
          symbol: "a",
          repliconId: MG1655_CHROMOSOME_ID,
          origin: "initial",
          roleTags: ["x"],
          uniprotCheck: "unchecked",
        },
      ],
    };
    expect(() => initialGenes({ "x/genes_initial.synechocystis-pcc6803.json": other }, strains)).toThrow(
      /存在しない DNA 分子/,
    );
  });

  it("ファイルがない株は0件(エラーにしない)", () => {
    expect(initialGenes({}, strains)).toEqual([]);
  });
});

describe("初期データのファイル名 → 株(scripts/lib/strains.ts と同じ決まり。tests/strains-lib.test.ts と同じ表)", () => {
  it.each([
    ["genes_initial.json", "ecoli-k12-mg1655"],
    ["genes_initial.synechocystis-pcc6803.json", "synechocystis-pcc6803"],
    ["genes_initial.bsubtilis-168.json", "bsubtilis-168"],
    ["strains.json", null],
    ["genes_initial.json.bak", null],
  ])("%s → %s", (name, id) => {
    expect(initialFileStrainId(name)).toBe(id);
  });
});
