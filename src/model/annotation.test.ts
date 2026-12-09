import { describe, expect, it } from "vitest";
import {
  type Annotation,
  GO_SOURCE_NOTE,
  isEchoName,
  isHypotheticalName,
  isUnknownFunction,
  panelNames,
  toAnnotation,
} from "./annotation";

const f = (field: string, value: unknown, extra: Record<string, unknown> = {}) => ({
  field,
  value,
  source_db: "uniprot",
  source_id: "P00722",
  source_release: "2026_04",
  retrieved_at: "2026-12-10T00:00:00Z",
  method: "verbatim",
  derived_from: null,
  check: "unchecked",
  ...extra,
});

describe("toAnnotation(全遺伝子の詳細の1遺伝子分)", () => {
  it("行がなければ null(「詳細はまだありません」)", () => {
    expect(toAnnotation([])).toBeNull();
    expect(toAnnotation(null)).toBeNull();
  });

  it("項目と出典をまとめる(自動の要約は derived なので出典に重ねない)", () => {
    const a = toAnnotation([
      f("protein_name_en", "Beta-galactosidase"),
      f("function_en", "Hydrolyzes lactose."),
      f("summary_ja", "乳糖を分解する。", { source_db: "derived", method: "auto_summary", source_id: null }),
      f("role_tags", ["糖代謝"], { source_db: "go", source_id: null, source_release: "2026-11-01", method: "mapped" }),
    ]);
    expect(a).toEqual({
      proteinName: "Beta-galactosidase",
      uniprotId: null,
      summaryJa: "乳糖を分解する。",
      functionEn: "Hydrolyzes lactose.",
      roleTags: ["糖代謝"],
      goTags: [],
      productNcbi: null,
      reviewed: null,
      sharedLoci: [],
      ec: [],
      keywords: [],
      go: { P: [], F: [], C: [] },
      sources: [
        "Gene Ontology リリース 2026-11-01(取得 2026-12-10)",
        "UniProt P00722 リリース 2026_04(取得 2026-12-10)",
      ],
    });
  });

  it("GO の穴埋めのタグ(role_tags_go)は goTags に分ける(Q-24)", () => {
    const a = toAnnotation([
      f("role_tags", ["未分類"], { source_db: "derived", method: "mapped" }),
      f("role_tags_go", ["輸送"], { source_db: "derived", method: "mapped" }),
    ]);
    expect(a?.roleTags).toEqual(["未分類"]);
    expect(a?.goTags).toEqual(["輸送"]);
  });

  it("問題ありの印(flagged)の項目は出さない", () => {
    const a = toAnnotation([
      f("protein_name_en", "X"),
      f("summary_ja", "誤り", { source_db: "derived", method: "auto_summary", check: "flagged" }),
    ]);
    expect(a?.summaryJa).toBeNull();
    expect(a?.proteinName).toBe("X");
  });

  it("作り方が分からない行は捨てる", () => {
    expect(toAnnotation([f("protein_name_en", "X", { method: "guess" })])).toBeNull();
  });

  it("UniProt がない遺伝子は、NCBI の産物名だけでも出す", () => {
    const a = toAnnotation([
      f("product_ncbi", "tRNA-Leu", { source_db: "ncbi", source_id: "NC_000913.3", source_release: "2026-09-02" }),
    ]);
    expect(a?.productNcbi).toBe("tRNA-Leu");
    expect(a?.proteinName).toBeNull();
    expect(a?.reviewed).toBeNull();
    expect(a?.sources).toEqual(["NCBI RefSeq NC_000913.3 更新 2026-09-02(取得 2026-12-10)"]);
  });

  it("Swiss-Prot か TrEMBL か、同じ配列のコピーの番号を読む", () => {
    const a = toAnnotation([
      f("uniprot_id", "Q6YRR6"),
      f("uniprot_reviewed", false),
      f("uniprot_shared_loci", ["slr6029"]),
    ]);
    // UniProt の番号があれば、名前がなくてもリンクを出すので null にしない(P5-1)
    expect(a?.uniprotId).toBe("Q6YRR6");
    expect(a?.reviewed).toBe(false);
    expect(a?.proteinName).toBeNull();
    const b = toAnnotation([
      f("protein_name_en", "X"),
      f("uniprot_reviewed", true),
      f("uniprot_shared_loci", ["slr6029", 3]),
    ]);
    expect(b?.reviewed).toBe(true);
    expect(b?.sharedLoci).toEqual(["slr6029"]);
  });

  it("名前と UniProt だけの詳細(P5): 名前と番号があり、要約はない。flagged の番号は出さない", () => {
    const a = toAnnotation([
      f("uniprot_id", "P05648"),
      f("uniprot_reviewed", true),
      f("protein_name_en", "Chromosomal replication initiator protein DnaA"),
    ]);
    expect(a).toMatchObject({ uniprotId: "P05648", proteinName: "Chromosomal replication initiator protein DnaA" });
    expect(a?.summaryJa).toBeNull();
    expect(a?.roleTags).toEqual([]);
    const flagged = toAnnotation([f("uniprot_id", "P05648", { check: "flagged" }), f("protein_name_en", "X")]);
    expect(flagged?.uniprotId).toBeNull();
    expect(toAnnotation([f("uniprot_id", "P05648", { check: "flagged" })])).toBeNull();
  });
});

describe("詳細パネルに出す項目(予定②。SPEC.md 4章 F-03・Q-36)", () => {
  it("EC・キーワード(Technical term を除く)・GO(種類ごと)を読み、GO の出典に自動付与の一言を足す", () => {
    const a = toAnnotation([
      f("ec", ["3.6.4.-"]),
      f("keywords", [
        { id: "KW-0181", name: "Complete proteome", category: "Technical term" },
        { id: "KW-1185", name: "Reference proteome", category: "Technical term" },
        { id: "KW-0235", name: "DNA replication", category: "Biological process" },
        { id: "KW-0067", name: "ATP-binding", category: "Ligand" },
      ]),
      f("go_ids", [
        { id: "GO:0005737", term: "C:cytoplasm" },
        { id: "GO:0006270", term: "P:DNA replication initiation" },
        { id: "GO:0005524", term: "F:ATP binding" },
        { id: "GO:0003688", term: "F:DNA replication origin binding" },
        { id: "GO:1", term: "壊れた形" },
      ]),
    ]);
    expect(a?.ec).toEqual(["3.6.4.-"]);
    expect(a?.keywords).toEqual(["DNA replication", "ATP-binding"]);
    expect(a?.go).toEqual({
      P: [{ id: "GO:0006270", name: "DNA replication initiation" }],
      F: [
        { id: "GO:0005524", name: "ATP binding" },
        { id: "GO:0003688", name: "DNA replication origin binding" },
      ],
      C: [{ id: "GO:0005737", name: "cytoplasm" }],
    });
    expect(a?.sources).toContain(`Gene Ontology(UniProt 2026_04 の項目に載っているもの。${GO_SOURCE_NOTE})`);
  });

  it("キーワードが Technical term だけなら、それだけでは空のまま", () => {
    expect(
      toAnnotation([f("keywords", [{ id: "KW-1185", name: "Reference proteome", category: "Technical term" }])]),
    ).toBeNull();
  });

  it("おうむ返しの名前を見分ける(番号・遺伝子名と比べる)", () => {
    expect(isEchoName("Sll7029 protein", "sll7029")).toBe(true);
    expect(isEchoName("Uncharacterized protein YaaC", "BSU00080", "yaaC")).toBe(true);
    expect(isEchoName("Protein FixA", "b0041", "fixA")).toBe(true);
    expect(isEchoName("Uncharacterized protein", "SAOUHSC_00003")).toBe(true);
    expect(isEchoName("Uncharacterized protein slr1128", "slr1128")).toBe(true);
    expect(isEchoName("Chromosomal replication initiator protein DnaA", "BSU00010", "dnaA")).toBe(false);
    expect(isEchoName("DUF948 domain-containing protein", "Synpcc7942_0006")).toBe(false);
    expect(isHypotheticalName("hypothetical protein")).toBe(true);
    expect(isHypotheticalName("Uma2 family endonuclease")).toBe(false);
  });

  it("おうむ返しなら NCBI の産物名を主にし、NCBI も hypothetical なら UniProt のまま。同じ文字なら1つだけ", () => {
    expect(panelNames({ proteinName: "Slr1315 protein", productNcbi: "Uma2 family endonuclease" }, "slr1315")).toEqual({
      primary: { text: "Uma2 family endonuclease", source: "NCBI" },
      secondary: { text: "Slr1315 protein", source: "UniProt" },
    });
    expect(panelNames({ proteinName: "Slr0613 protein", productNcbi: "hypothetical protein" }, "slr0613")).toEqual({
      primary: { text: "Slr0613 protein", source: "UniProt" },
      secondary: { text: "hypothetical protein", source: "NCBI" },
    });
    expect(panelNames({ proteinName: "Transposase", productNcbi: "transposase" }, "ssl0426").secondary).toBeNull();
    expect(panelNames({ proteinName: null, productNcbi: "tRNA-Leu" }, "b0001")).toEqual({
      primary: { text: "tRNA-Leu", source: "NCBI" },
      secondary: null,
    });
  });

  it("機能は未解明: 名前が hypothetical などだけで、要約・GO・キーワード・EC がないとき", () => {
    const base = toAnnotation([
      f("protein_name_en", "Sll5006 protein"),
      f("product_ncbi", "hypothetical protein", { source_db: "ncbi" }),
    ]) as Annotation;
    expect(isUnknownFunction(base, "sll5006")).toBe(true);
    expect(isUnknownFunction({ ...base, keywords: ["Membrane"] }, "sll5006")).toBe(false);
    expect(isUnknownFunction({ ...base, productNcbi: "HNH endonuclease" }, "sll5006")).toBe(false);
    const ncbiOnly = toAnnotation([f("product_ncbi", "hypothetical protein", { source_db: "ncbi" })]) as Annotation;
    expect(isUnknownFunction(ncbiOnly, "SGL_RS19675")).toBe(true);
  });
});
