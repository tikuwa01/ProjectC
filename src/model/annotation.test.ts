import { describe, expect, it } from "vitest";
import { toAnnotation } from "./annotation";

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
