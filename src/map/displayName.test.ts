import { describe, expect, it } from "vitest";
import type { Gene } from "../model/types";
import { LABEL_MAX_CHARS, labelText, truncateLabel } from "./displayName";
import { groupName } from "./labels";
import { fitLabel, hitPrefix } from "./drawGenes";
import { uniprotStructureUrl } from "./GenePanel";

const detailed = (proteinName: string | null, alias: string | null) =>
  ({ symbol: "gyrA", origin: "initial", proteinName, alias }) as Gene;

describe("表示名(F-06)", () => {
  it("遺伝子名・タンパク質名・通称を出す。空なら遺伝子名", () => {
    const g = detailed("DNAジャイレース サブユニットA", "GyrA");
    expect(labelText(g, "symbol")).toBe("gyrA");
    expect(labelText(g, "protein")).toBe("DNAジャイレース サブユニットA");
    expect(labelText(g, "alias")).toBe("GyrA");
    expect(labelText(detailed(null, " "), "protein")).toBe("gyrA");
    expect(labelText(detailed(null, " "), "alias")).toBe("gyrA");
  });

  it("周辺の遺伝子は、いつも遺伝子名", () => {
    const n = { symbol: "yfaA", origin: "neighbor" } as Gene;
    expect(labelText(n, "protein")).toBe("yfaA");
    expect(labelText(n, "alias")).toBe("yfaA");
  });

  it(`${LABEL_MAX_CHARS}文字を超えたら「…」で切る(サロゲートペアも1文字)`, () => {
    expect(truncateLabel("β-ガラクトシダーゼ")).toBe("β-ガラクトシダーゼ");
    expect(truncateLabel("UvrABCエンドヌクレアーゼ サブユニットA")).toBe("UvrABCエンドヌクレ…");
    expect(truncateLabel("𠮷".repeat(13))).toBe(`${"𠮷".repeat(12)}…`);
    // 切った所の空白は残さない
    expect(truncateLabel("DNAポリメラーゼIII αサブユニット")).toBe("DNAポリメラーゼIII…");
  });

  it("まとまりの名前: タンパク質名では頭がそろっても「ほか」", () => {
    expect(groupName(["Lacリプレッサー", "Lacパーミアーゼ"])).toBe("Lac ×2");
    expect(groupName(["Lacリプレッサー", "Lacパーミアーゼ"], false)).toBe("Lacリプレッサー ほか1");
    expect(groupName(["β-ガラクトシダーゼ"], false)).toBe("β-ガラクトシダーゼ");
  });
});

describe("UniProt のリンク(F-07)", () => {
  it("その項目の立体構造の欄", () => {
    expect(uniprotStructureUrl("P0AES4")).toBe("https://www.uniprot.org/uniprotkb/P0AES4/entry#structure");
  });
});

describe("画面の端で名前を短くする(F-06)", () => {
  // 1文字 10px として測る
  const ctx = { measureText: (t: string) => ({ width: [...t].length * 10 }) };
  it("入れば、そのまま", () => {
    expect(fitLabel(ctx, "gyrA", 100)).toBe("gyrA");
  });
  it("入らなければ名前の部分を短くし、番号と「ほか」は残す", () => {
    expect(fitLabel(ctx, "ラクトースパーミアーゼ ほか2", 120)).toBe("ラクトースパ… ほか2");
    expect(fitLabel(ctx, "① β-ガラクトシダーゼ", 106)).toBe("① β-ガラクトシ…");
    expect(fitLabel(ctx, "①〜③ ラクトースパーミアーゼ ほか2", 166)).toBe("①〜③ ラクトースパー… ほか2");
    expect(fitLabel(ctx, "30Sリボソームタンパク質 S12", 86)).toBe("30Sリボソー…");
  });
  it("名前は最低2文字残す", () => {
    expect(fitLabel(ctx, "グルタミン合成酵素", 10)).toBe("グル…");
  });
});

describe("ヒットの番号の頭(環の名前つき。P3 タスク4)", () => {
  const ctx = { measureText: (t: string) => ({ width: [...t].length * 10 }) };
  const chr = { kind: "chromosome", name: "染色体" };
  const pSYSA = { kind: "plasmid", name: "pSYSA" };
  it("染色体は番号だけ、ほかの環は名前を前に付ける", () => {
    expect(hitPrefix(chr, [1])).toBe("①");
    expect(hitPrefix(chr, [1, 2, 3])).toBe("①〜③");
    expect(hitPrefix(pSYSA, [1])).toBe("pSYSA ①");
    expect(hitPrefix(pSYSA, [2, 3])).toBe("pSYSA ②〜③");
  });
  it("短くするときも、環の名前と番号は残す", () => {
    // 1文字 10px。名前の側だけ短くなる
    expect(fitLabel(ctx, "pSYSA ① ATP依存DNAヘリカーゼ", 166, "pSYSA")).toBe("pSYSA ① ATP依存DN…");
    expect(fitLabel(ctx, "pSYSA ①〜③ recD2 ほか2", 176, "pSYSA")).toBe("pSYSA ①〜③ re… ほか2");
    // とても狭くても、環の名前と番号は切らない(名前は最低2文字)
    expect(fitLabel(ctx, "pSYSA ① ATP依存DNAヘリカーゼ", 56, "pSYSA")).toBe("pSYSA ① AT…");
  });
  it("環の名前を渡さなければ、今までどおり(名前は頭として扱わない)", () => {
    expect(fitLabel(ctx, "pSYSA ① ATP依存DNAヘリカーゼ", 56)).toBe("pSYS…");
  });
});
