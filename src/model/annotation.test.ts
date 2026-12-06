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
      summaryJa: "乳糖を分解する。",
      functionEn: "Hydrolyzes lactose.",
      roleTags: ["糖代謝"],
      sources: [
        "Gene Ontology リリース 2026-11-01(取得 2026-12-10)",
        "UniProt P00722 リリース 2026_04(取得 2026-12-10)",
      ],
    });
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
});
