import { describe, expect, it } from "vitest";
import {
  duplicateOf,
  type GeneDraft,
  geneRow,
  nameKey,
  parseSubmission,
  type SubmissionContext,
  validateGene,
  validateNote,
  noteRow,
} from "./submission";

const ctx: SubmissionContext = {
  replicons: (id) => (id === "s1" ? [{ id: "s1:chr", length: 1000 }] : []),
  tagNames: new Set(["輸送", "翻訳", "転写", "DNA複製"]),
};

const gene = (over: Partial<GeneDraft> = {}): GeneDraft => ({
  strainId: "s1",
  repliconId: "s1:chr",
  symbol: "abcD",
  proteinName: "",
  alias: "",
  roleTags: ["輸送"],
  description: "",
  uniprotId: "",
  start: 1,
  end: 1000,
  strand: "-",
  sourceNote: "",
  ...over,
});

const fields = (g: GeneDraft) => validateGene(g, ctx).map((e) => e.field);

describe("validateGene", () => {
  it("正しい形なら誤りなし", () => expect(validateGene(gene(), ctx)).toEqual([]));

  it("必須: 株・DNA 分子・名前・位置・向き・タグ", () => {
    expect(fields(gene({ strainId: "x" }))).toContain("strainId");
    expect(fields(gene({ repliconId: "x" }))).toEqual(["repliconId"]);
    expect(fields(gene({ symbol: "  " }))).toEqual(["symbol"]);
    expect(fields(gene({ start: null, end: null }))).toEqual(["start", "end"]);
    expect(fields(gene({ strand: "" }))).toEqual(["strand"]);
    expect(fields(gene({ roleTags: [] }))).toEqual(["roleTags"]);
  });

  it("位置は 1〜DNA 分子の長さ", () => {
    expect(fields(gene({ start: 0 }))).toEqual(["start"]);
    expect(fields(gene({ end: 1001 }))).toEqual(["end"]);
  });

  it("タグ: 語彙の中、未分類以外、3個まで、重ならない", () => {
    expect(fields(gene({ roleTags: ["未分類"] }))).toEqual(["roleTags"]);
    expect(fields(gene({ roleTags: ["なにか"] }))).toEqual(["roleTags"]);
    expect(fields(gene({ roleTags: ["輸送", "翻訳", "転写", "DNA複製"] }))).toEqual(["roleTags"]);
    expect(fields(gene({ roleTags: ["輸送", "輸送"] }))).toEqual(["roleTags"]);
    expect(fields(gene({ roleTags: ["輸送", "翻訳", "転写"] }))).toEqual([]);
  });

  it("文字数(文字で数える)・リンクは出典だけ・名前に空白なし", () => {
    expect(fields(gene({ symbol: "あ".repeat(20) }))).toEqual([]);
    expect(fields(gene({ symbol: "あ".repeat(21) }))).toEqual(["symbol"]);
    expect(fields(gene({ symbol: "ab cd" }))).toEqual(["symbol"]);
    expect(fields(gene({ description: "www.example.com を見て" }))).toEqual(["description"]);
    expect(fields(gene({ sourceNote: "https://doi.org/10.1/x" }))).toEqual([]);
    expect(fields(gene({ description: "1行目\n2行目" }))).toEqual([]);
    expect(fields(gene({ proteinName: "a\nb" }))).toEqual(["proteinName"]);
    expect(fields(gene({ alias: "a\u0007" }))).toEqual(["alias"]);
  });

  it("UniProt の番号は形だけ確かめる", () => {
    expect(fields(gene({ uniprotId: "P00722" }))).toEqual([]);
    expect(fields(gene({ uniprotId: "A0A0H3JPP2" }))).toEqual([]);
    expect(fields(gene({ uniprotId: "p00722" }))).toEqual(["uniprotId"]);
  });
});

describe("validateNote", () => {
  const note = { strainId: "s1", locusTag: "b0344", visitorGeneId: "", note: "メモ", sourceNote: "" };
  it("メモは必須で1000字まで・リンク不可", () => {
    expect(validateNote(note, ctx)).toEqual([]);
    expect(validateNote({ ...note, note: " " }, ctx).map((e) => e.field)).toEqual(["note"]);
    expect(validateNote({ ...note, note: "a".repeat(1001) }, ctx).map((e) => e.field)).toEqual(["note"]);
    expect(validateNote({ ...note, note: "http://x" }, ctx).map((e) => e.field)).toEqual(["note"]);
    expect(validateNote({ ...note, locusTag: "b 1" }, ctx).map((e) => e.field)).toEqual(["locusTag"]);
  });
  it("宛先は番号のある遺伝子か訪問者の遺伝子の id のどちらか1つ(Q-54)", () => {
    const vg = "1D871D9E-7C73-4FEA-8B0B-841D0BF407C1";
    expect(validateNote({ ...note, locusTag: "", visitorGeneId: vg }, ctx)).toEqual([]);
    expect(validateNote({ ...note, visitorGeneId: vg }, ctx).map((e) => e.field)).toEqual(["locusTag"]);
    expect(validateNote({ ...note, locusTag: "" }, ctx).map((e) => e.field)).toEqual(["locusTag"]);
    expect(validateNote({ ...note, locusTag: "", visitorGeneId: "zzz" }, ctx).map((e) => e.field)).toEqual([
      "locusTag",
    ]);
    expect(noteRow({ ...note, locusTag: "", visitorGeneId: vg })).toMatchObject({
      locus_tag: null,
      visitor_gene_id: vg.toLowerCase(),
    });
    expect(noteRow(note)).toMatchObject({ locus_tag: "b0344", visitor_gene_id: null });
  });
});

describe("parseSubmission・geneRow・duplicateOf", () => {
  it("形が違えば null。位置は整数だけ", () => {
    expect(parseSubmission(null)).toBeNull();
    expect(parseSubmission({ kind: "gene", gene: { roleTags: "輸送" } })).toBeNull();
    const s = parseSubmission({ kind: "gene", gene: { ...gene(), start: 1.5 }, turnstileToken: "t" });
    expect(s?.kind === "gene" && s.gene.start).toBeNull();
  });

  it("行にするとき、空は null、前後の空白を取る", () => {
    expect(geneRow(gene({ symbol: " abcD ", alias: "  " }))).toMatchObject({ symbol: "abcD", alias: null });
  });

  it("名前の重なりは大文字・小文字と全角・半角を区別しない", () => {
    const known = new Map([[nameKey("lacZ"), "lacZ"]]);
    expect(duplicateOf(gene({ symbol: "ＬＡＣＺ" }), known)).toBe("lacZ");
    expect(duplicateOf(gene({ alias: "lacz" }), known)).toBe("lacZ");
    expect(duplicateOf(gene(), known)).toBeNull();
  });
});
