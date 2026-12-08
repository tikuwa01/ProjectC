import { describe, expect, it } from "vitest";
import {
  initialFileName,
  initialFileStrainId,
  locusTagRegExp,
  readStrains,
  uniprotCacheKeys,
} from "../scripts/lib/strains.js";

/** src/model/data.test.ts と同じ表(アプリとスクリプトの決まりが同じであることを、同じ答えで確かめる) */
const INITIAL_FILE_CASES: [string, string | null][] = [
  ["genes_initial.json", "ecoli-k12-mg1655"],
  ["genes_initial.synechocystis-pcc6803.json", "synechocystis-pcc6803"],
  ["genes_initial.bsubtilis-168.json", "bsubtilis-168"],
  ["strains.json", null],
  ["genes_initial.json.bak", null],
];

describe("株ごとのファイルの名前の決まり(DESIGN.md 7.12)", () => {
  it("初期データのファイル名 → 株(アプリの src/model/data.test.ts と同じ表)", () => {
    for (const [n, id] of INITIAL_FILE_CASES) expect(initialFileStrainId(n)).toBe(id);
    expect(initialFileStrainId("genes_initial.json")).toBe("ecoli-k12-mg1655");
    expect(initialFileStrainId("genes_initial.bsubtilis-168.json")).toBe("bsubtilis-168");
    expect(initialFileStrainId("strains.json")).toBeNull();
  });
  it("株 → 初期データのファイル名(行き来して同じ)", () => {
    for (const id of ["ecoli-k12-mg1655", "synechocystis-pcc6803", "bsubtilis-168"])
      expect(initialFileStrainId(initialFileName(id))).toBe(id);
  });
  it("UniProt のキャッシュ名と番号の形を strains.json から決める(今の2株は前の直書きと同じ)", async () => {
    const strains = await readStrains();
    const by = (id: string) => strains.find((s: { id: string }) => s.id === id)!;
    expect(uniprotCacheKeys(by("ecoli-k12-mg1655"))).toEqual(["NC_000913.3"]);
    expect(uniprotCacheKeys(by("synechocystis-pcc6803"))).toEqual(["organism-1111708"]);
    expect(locusTagRegExp(by("ecoli-k12-mg1655"))).toBeNull();
    const kazusa = locusTagRegExp(by("synechocystis-pcc6803"))!;
    expect(["sll0001", "slr0611", "ssl0020", "smr0001"].every((t) => kazusa.test(t))).toBe(true);
    expect(kazusa.test("SGL_RS01000")).toBe(false);
  });
  it("old_locus_tag の株に番号の形がなければ止まる", () => {
    expect(() => locusTagRegExp({ id: "x", locusTagSource: "old_locus_tag" })).toThrow(/locusTagPattern/);
  });
});
