import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { applyToCurated, formatCurated, type CuratedDoc } from "../scripts/lib/curated.js";
import type { GeneratedGene } from "../scripts/lib/verify.js";

const gen = (over: Partial<GeneratedGene>): GeneratedGene => ({
  locusTag: "b0344",
  symbol: "lacZ",
  synonyms: ["ECK0341"],
  start: 363231,
  end: 366305,
  strand: "-",
  pseudo: false,
  product: "beta-galactosidase",
  proteinId: "NP_414878.1",
  uniprotId: "P00722",
  uniprotCheck: "verified",
  positionCheck: "verified",
  checkNotes: [],
  ...over,
});

const generated = [
  gen({}),
  gen({
    locusTag: "b4143",
    symbol: "groL",
    synonyms: ["ECK4137", "groEL", "mopA"],
    uniprotId: "P0A6F5",
    start: 4371025,
    end: 4372671,
    strand: "+",
  }),
  gen({ locusTag: "b9001", symbol: "dupA", synonyms: ["sharedX"], uniprotId: "P90001" }),
  gen({ locusTag: "b9002", symbol: "dupB", synonyms: ["sharedX"], uniprotId: "P90002" }),
];

const human = {
  symbol: "lacZ",
  proteinName: "β-ガラクトシダーゼ",
  alias: "β-gal",
  roleTags: ["糖代謝"],
  uniprotId: "P00722",
  uniprotCheck: "unchecked",
  description: "説明",
  position: null,
  origin: "initial",
};

const doc = (genes: CuratedDoc["genes"]): CuratedDoc => ({ strain: "x", genes });

describe("applyToCurated", () => {
  it("機械の項目だけを書き込み、人の項目には触れない", () => {
    const r = applyToCurated(doc([human]), generated, new Set(), "NC_000913.3 / 2026-12-03");
    expect(r.failures).toEqual([]);
    const g = r.doc.genes[0]!;
    expect(g).toEqual({
      ...human,
      uniprotCheck: "verified",
      position: { start: 363231, end: 366305, strand: "-" },
      locusTag: "b0344",
      synonyms: ["ECK0341"],
      positionCheck: "verified",
      positionSource: "NC_000913.3 / 2026-12-03",
      checkNotes: [],
    });
    // いまある項目の並びは変えない
    expect(Object.keys(g).slice(0, 9)).toEqual(Object.keys(human));
  });

  it("人の UniProt ID が NCBI と違えば上書きせず、unchecked にして失敗", () => {
    const r = applyToCurated(doc([{ ...human, uniprotId: "P0A9J6" }]), generated, new Set(), "s");
    expect(r.failures).toHaveLength(1);
    expect(r.doc.genes[0]!.uniprotId).toBe("P0A9J6");
    expect(r.doc.genes[0]!.uniprotCheck).toBe("unchecked");
  });

  it("全遺伝子側で照合に失敗した遺伝子は、人のデータでは失敗", () => {
    const r = applyToCurated(doc([human]), [gen({ uniprotCheck: "unchecked" })], new Set(["b0344"]), "s");
    expect(r.failures).toHaveLength(1);
  });

  it("遺伝子名で見つからなければ別名で結びつける(注意を残す)", () => {
    const r = applyToCurated(doc([{ ...human, symbol: "groEL", uniprotId: "P0A6F5" }]), generated, new Set(), "s");
    expect(r.failures).toEqual([]);
    expect(r.doc.genes[0]!.locusTag).toBe("b4143");
    expect(r.notes.join()).toContain("groL");
  });

  it("候補が2つ以上、または見つからなければ失敗", () => {
    const r = applyToCurated(
      doc([
        { ...human, symbol: "sharedX" },
        { ...human, symbol: "nope" },
      ]),
      generated,
      new Set(),
      "s",
    );
    expect(r.failures).toHaveLength(2);
    expect(r.failures[0]).toContain("2つ以上");
  });

  it("b番号があれば、それで結びつける", () => {
    const r = applyToCurated(doc([{ ...human, symbol: "anything", locusTag: "b0344" }]), generated, new Set(), "s");
    expect(r.matched[0]!.locusTag).toBe("b0344");
  });
});

describe("formatCurated", () => {
  it("いまの data/genes_initial.json の書式をそのまま再現できる(取得前の版で確認)", () => {
    const original = readFileSync(new URL("./fixtures/genes_initial.before.json", import.meta.url), "utf8");
    expect(formatCurated(JSON.parse(original) as CuratedDoc)).toBe(original);
  });
});
