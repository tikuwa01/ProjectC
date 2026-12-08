// 全遺伝子の詳細(SPEC.md 7章、docs/DESIGN.md 5.2)の1遺伝子分を、詳細パネルで出す形にする。
// 中身はタスク5.5 で入れる。項目ごとに出典(取り込み元・番号・リリース・取得日)と作り方を持つ。

export type AnnotationMethod = "verbatim" | "mapped" | "auto_summary";

export interface AnnotationField {
  value: unknown;
  sourceDb: string;
  sourceId: string | null;
  sourceRelease: string | null;
  retrievedAt: string | null;
  method: AnnotationMethod;
  check: "unchecked" | "spot_checked" | "flagged";
}

export interface Annotation {
  proteinName: string | null;
  /** UniProt の番号(周辺の遺伝子でも、F-07 のリンクに使う。SPEC.md 4章) */
  uniprotId: string | null;
  /** 日本語の要約(自動で作ったもの) */
  summaryJa: string | null;
  /** 要約の元の文(英語、取り込み元のまま) */
  functionEn: string | null;
  /** 役割タグ(UniProt のキーワードから。role_tags) */
  roleTags: string[];
  /** GO の穴埋めで付けたタグ(role_tags_go。Q-24・Q-29)。パネルでは「GO から」の札を付ける */
  goTags: string[];
  /** NCBI の産物名(UniProt がない遺伝子では、これが名前の代わり) */
  productNcbi: string | null;
  /** UniProt の項目が Swiss-Prot(人が確かめた項目)か。UniProt がなければ null */
  reviewed: boolean | null;
  /** 同じ UniProt の項目にまとめられた、同じ株のほかの遺伝子の番号(同じ配列のコピー) */
  sharedLoci: string[];
  /** 出典の一覧(重ならないように、取り込み元・番号・リリースでまとめる) */
  sources: string[];
}

const SOURCE_NAMES: Record<string, string> = { uniprot: "UniProt", ncbi: "NCBI RefSeq", go: "Gene Ontology" };
const METHODS = new Set(["verbatim", "mapped", "auto_summary"]);
const CHECKS = new Set(["unchecked", "spot_checked", "flagged"]);

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);

export function parseAnnotationFields(rows: unknown): Map<string, AnnotationField> {
  const out = new Map<string, AnnotationField>();
  for (const v of Array.isArray(rows) ? (rows as unknown[]) : []) {
    if (typeof v !== "object" || v === null) continue;
    const o = v as Record<string, unknown>;
    const field = str(o.field);
    const sourceDb = str(o.source_db);
    if (!field || !sourceDb || !METHODS.has(String(o.method))) continue;
    out.set(field, {
      value: o.value,
      sourceDb,
      sourceId: str(o.source_id),
      sourceRelease: str(o.source_release),
      retrievedAt: str(o.retrieved_at),
      method: o.method as AnnotationMethod,
      check: CHECKS.has(String(o.check)) ? (o.check as AnnotationField["check"]) : "unchecked",
    });
  }
  return out;
}

/** 行 → パネルの中身。出せる項目が1つもなければ null(「詳細はまだありません」) */
export function toAnnotation(rows: unknown): Annotation | null {
  const f = parseAnnotationFields(rows);
  if (f.size === 0) return null;
  const text = (k: string) => {
    const x = f.get(k);
    // 問題ありの印(flagged)の項目は出さない
    return x && x.check !== "flagged" ? str(x.value) : null;
  };
  const list = (k: string): string[] => {
    const x = f.get(k);
    return x && x.check !== "flagged" && Array.isArray(x.value)
      ? x.value.filter((t): t is string => str(t) !== null)
      : [];
  };
  const roleTags = list("role_tags");
  const goTags = list("role_tags_go");
  const rev = f.get("uniprot_reviewed");
  const sources = new Set<string>();
  for (const x of f.values()) {
    if (x.sourceDb === "derived") continue;
    const name = SOURCE_NAMES[x.sourceDb] ?? x.sourceDb;
    const parts = [
      name,
      x.sourceId,
      x.sourceRelease ? `${x.sourceDb === "ncbi" ? "更新" : "リリース"} ${x.sourceRelease}` : null,
    ].filter(Boolean);
    const date = x.retrievedAt ? `(取得 ${x.retrievedAt.slice(0, 10)})` : "";
    sources.add(parts.join(" ") + date);
  }
  const annotation: Annotation = {
    proteinName: text("protein_name_en"),
    uniprotId: text("uniprot_id"),
    summaryJa: text("summary_ja"),
    functionEn: text("function_en"),
    roleTags,
    goTags,
    productNcbi: text("product_ncbi"),
    reviewed: rev && typeof rev.value === "boolean" ? rev.value : null,
    sharedLoci: list("uniprot_shared_loci"),
    sources: [...sources].sort(),
  };
  const empty =
    !annotation.proteinName &&
    !annotation.uniprotId &&
    !annotation.summaryJa &&
    !annotation.functionEn &&
    !annotation.productNcbi &&
    roleTags.length === 0 &&
    goTags.length === 0;
  return empty ? null : annotation;
}
