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
  /** EC 番号(UniProt) */
  ec: string[];
  /** UniProt のキーワードの名前(英語のまま)。分類 Technical term は除く(Q-36) */
  keywords: string[];
  /** UniProt の項目に載っている GO。種類ごと(生物学的プロセス・分子機能・細胞の構成要素) */
  go: Record<GoAspect, GoTerm[]>;
  /** 出典の一覧(重ならないように、取り込み元・番号・リリースでまとめる) */
  sources: string[];
}

export type GoAspect = "P" | "F" | "C";
export interface GoTerm {
  id: string;
  name: string;
}
export const GO_ASPECTS: readonly { key: GoAspect; label: string }[] = [
  { key: "P", label: "生物学的プロセス" },
  { key: "F", label: "分子機能" },
  { key: "C", label: "細胞の構成要素" },
];

/** GO の出典の一言(SPEC.md 4章 F-03。実験で確かめた根拠に見えないように) */
export const GO_SOURCE_NOTE = "自動付与(電子的な注釈)を含み、根拠の種類(証拠コード)は持っていません";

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
  const objects = (k: string): Record<string, unknown>[] => {
    const x = f.get(k);
    return x && x.check !== "flagged" && Array.isArray(x.value)
      ? x.value.filter((t): t is Record<string, unknown> => typeof t === "object" && t !== null)
      : [];
  };
  const keywords = objects("keywords")
    .filter((k) => k.category !== "Technical term")
    .map((k) => str(k.name))
    .filter((n): n is string => n !== null);
  const go: Record<GoAspect, GoTerm[]> = { P: [], F: [], C: [] };
  for (const t of objects("go_ids")) {
    const id = str(t.id);
    const m = /^([PFC]):(.+)$/.exec(str(t.term) ?? "");
    if (!id || !m) continue;
    go[m[1] as GoAspect].push({ id, name: (m[2] ?? "").trim() });
  }
  const hasGo = go.P.length + go.F.length + go.C.length > 0;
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
  const goField = f.get("go_ids");
  if (hasGo && goField) {
    const rel = goField.sourceDb === "uniprot" && goField.sourceRelease ? ` ${goField.sourceRelease}` : "";
    sources.add(`Gene Ontology(UniProt${rel} の項目に載っているもの。${GO_SOURCE_NOTE})`);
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
    ec: list("ec"),
    keywords,
    go,
    sources: [...sources].sort(),
  };
  const empty =
    !annotation.proteinName &&
    !annotation.uniprotId &&
    !annotation.summaryJa &&
    !annotation.functionEn &&
    !annotation.productNcbi &&
    roleTags.length === 0 &&
    goTags.length === 0 &&
    annotation.ec.length === 0 &&
    keywords.length === 0 &&
    !hasGo;
  return empty ? null : annotation;
}

const HYPOTHETICAL =
  /^(hypothetical protein|uncharacterized protein|putative uncharacterized protein|conserved hypothetical protein|conserved hypothetical phage protein|predicted protein)\b/i;

/** 名前が hypothetical・uncharacterized など、働きを言わない名前か */
export function isHypotheticalName(name: string | null | undefined): boolean {
  return !name || HYPOTHETICAL.test(name.trim());
}

/** UniProt の名前が、遺伝子の番号・遺伝子名のおうむ返しか(Q-36。例「Sll7029 protein」「Protein FixA」) */
export function isEchoName(name: string, locusTag: string, symbol?: string | null): boolean {
  const n = name.trim().toLowerCase().replace(/\s+/g, " ");
  if (n === "uncharacterized protein" || n === "putative uncharacterized protein") return true;
  const ids = [locusTag, symbol].filter((x): x is string => !!x).map((x) => x.toLowerCase());
  return ids.some(
    (t) =>
      n === `${t} protein` ||
      n === `protein ${t}` ||
      n === `uncharacterized protein ${t}` ||
      n === `putative uncharacterized protein ${t}`,
  );
}

export type NameSource = "UniProt" | "NCBI";
export interface PanelName {
  text: string;
  source: NameSource;
}

/** 詳細パネルの名前: 主と、もう一方(同じ文字なら出さない)。SPEC.md 4章 F-03・Q-36 */
export function panelNames(
  a: Pick<Annotation, "proteinName" | "productNcbi">,
  locusTag: string,
  symbol?: string | null,
): { primary: PanelName | null; secondary: PanelName | null } {
  const uni: PanelName | null = a.proteinName ? { text: a.proteinName, source: "UniProt" } : null;
  const ncbi: PanelName | null = a.productNcbi ? { text: a.productNcbi, source: "NCBI" } : null;
  if (!uni || !ncbi) return { primary: uni ?? ncbi, secondary: null };
  const same = uni.text.trim().toLowerCase() === ncbi.text.trim().toLowerCase();
  const ncbiFirst = isEchoName(uni.text, locusTag, symbol) && !isHypotheticalName(ncbi.text);
  const [primary, secondary] = ncbiFirst ? [ncbi, uni] : [uni, ncbi];
  return { primary, secondary: same ? null : secondary };
}

/** 機能が分からないときの一言(SPEC.md 4章 F-03 の使い分け。行が1つもないときは「詳細はまだありません。」) */
export const UNKNOWN_FUNCTION_NOTE = "機能は未解明です(NCBI・UniProt の名前が hypothetical など)。";

/** 行はあるが、名前が hypothetical などだけで、要約・GO・キーワード・EC がないか */
export function isUnknownFunction(a: Annotation, locusTag: string, symbol?: string | null): boolean {
  if (a.summaryJa || a.ec.length > 0 || a.keywords.length > 0) return false;
  if (a.go.P.length + a.go.F.length + a.go.C.length > 0) return false;
  const uniWeak = !a.proteinName || isHypotheticalName(a.proteinName) || isEchoName(a.proteinName, locusTag, symbol);
  return uniWeak && isHypotheticalName(a.productNcbi);
}
