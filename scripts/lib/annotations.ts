// 全遺伝子の詳細(SPEC.md 7章、DESIGN.md 5.2、タスク5.5)の純粋な部品。
// 選び方・UniProt の応答の読み方・項目の組み立て・タグの対応・要約の確認・SQL の作り方。
// 通信とファイルの読み書きは scripts/annotations.ts で行う。

// ---------- 乱数(種で同じ結果) ----------

/** 種から決まる乱数(mulberry32)。0 以上 1 未満 */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 並べ替えた写し(Fisher–Yates)。元の配列は変えない */
export function shuffled<T>(items: readonly T[], rand: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

// ---------- 試行の遺伝子を選ぶ ----------

export type UniProtStatus = "swissprot" | "trembl" | "none";

export interface Candidate {
  strainId: string;
  repliconId: string;
  accession: string;
  locusTag: string;
  symbol: string | null;
  uniprotId: string | null;
  status: UniProtStatus;
  plasmid: boolean;
}

export interface Stratum {
  name: string;
  strainId: string;
  plasmid: boolean;
  /** null ならどの状態でもよい */
  status: UniProtStatus | null;
  count: number;
}

export interface Selected extends Candidate {
  stratum: string;
}

/**
 * 層ごとに、候補を locusTag の順に並べてから種で混ぜ、先頭から取る。
 * 層は順に処理し、同じ乱数の列を使う(同じ種・同じ候補なら同じ結果)。
 */
export function selectStratified(
  candidates: readonly Candidate[],
  strata: readonly Stratum[],
  seed: number,
): Selected[] {
  const rand = seededRandom(seed);
  const taken = new Set<string>();
  const out: Selected[] = [];
  for (const s of strata) {
    const pool = candidates
      .filter(
        (c) =>
          c.strainId === s.strainId &&
          c.plasmid === s.plasmid &&
          (s.status === null || c.status === s.status) &&
          !taken.has(`${c.strainId}/${c.locusTag}`),
      )
      .sort((a, b) => (a.locusTag < b.locusTag ? -1 : a.locusTag > b.locusTag ? 1 : 0));
    if (pool.length < s.count) {
      throw new Error(`層 ${s.name} の候補が足りません(${pool.length} < ${s.count})`);
    }
    for (const c of shuffled(pool, rand).slice(0, s.count)) {
      taken.add(`${c.strainId}/${c.locusTag}`);
      out.push({ ...c, stratum: s.name });
    }
  }
  return out;
}

// ---------- UniProt の応答(詳細の項目) ----------

export const DETAIL_FIELDS = "accession,reviewed,protein_name,cc_function,keyword,go_id,ec,gene_oln";

export interface Keyword {
  id: string;
  name: string;
  category: string | null;
}

export interface GoTerm {
  id: string;
  /** 例 "P:threonine biosynthetic process"(UniProt の GoTerm のまま) */
  term: string | null;
}

export interface DetailEntry {
  accession: string;
  reviewed: boolean;
  /** Swiss-Prot は推奨名(recommendedName)、TrEMBL は登録名(submissionNames の最初) */
  proteinName: string | null;
  proteinNameKind: "recommended" | "submitted" | null;
  /** Function の文(複数あれば空白でつなぐ)。取り込み元のまま */
  functionText: string | null;
  keywords: Keyword[];
  go: GoTerm[];
  ec: string[];
  /** Ordered locus names(UniProt が同じ配列のコピーを1項目にまとめていると、複数) */
  orderedLocusNames: string[];
}

interface RawName {
  fullName?: { value?: string };
  ecNumbers?: { value?: string }[];
}
interface RawDetail {
  primaryAccession: string;
  entryType?: string;
  proteinDescription?: {
    recommendedName?: RawName;
    submissionNames?: RawName[];
    includes?: { recommendedName?: RawName; submissionNames?: RawName[] }[];
    contains?: { recommendedName?: RawName; submissionNames?: RawName[] }[];
  };
  comments?: { commentType?: string; texts?: { value?: string }[] }[];
  keywords?: { id?: string; name?: string; category?: string }[];
  uniProtKBCrossReferences?: { database?: string; id?: string; properties?: { key?: string; value?: string }[] }[];
  genes?: { orderedLocusNames?: { value?: string }[] }[];
}

function ecOf(names: (RawName | undefined)[]): string[] {
  return names.flatMap((n) => (n?.ecNumbers ?? []).flatMap((e) => (e.value ? [e.value] : [])));
}

export function parseDetailEntry(r: RawDetail): DetailEntry {
  const pd = r.proteinDescription ?? {};
  const rec = pd.recommendedName?.fullName?.value ?? null;
  const sub = pd.submissionNames?.[0]?.fullName?.value ?? null;
  const parts = [...(pd.includes ?? []), ...(pd.contains ?? [])];
  const ec = [
    ...new Set([
      ...ecOf([pd.recommendedName, ...(pd.submissionNames ?? [])]),
      ...ecOf(parts.flatMap((p) => [p.recommendedName, ...(p.submissionNames ?? [])])),
    ]),
  ];
  const fn = (r.comments ?? [])
    .filter((c) => c.commentType === "FUNCTION")
    .flatMap((c) => (c.texts ?? []).flatMap((t) => (t.value ? [t.value] : [])));
  return {
    accession: r.primaryAccession,
    reviewed: (r.entryType ?? "").includes("Swiss-Prot"),
    proteinName: rec ?? sub,
    proteinNameKind: rec ? "recommended" : sub ? "submitted" : null,
    functionText: fn.length > 0 ? fn.join(" ") : null,
    keywords: (r.keywords ?? []).flatMap((k) =>
      k.id && k.name ? [{ id: k.id, name: k.name, category: k.category ?? null }] : [],
    ),
    go: (r.uniProtKBCrossReferences ?? [])
      .filter((x) => x.database === "GO" && x.id)
      .map((x) => ({ id: x.id as string, term: x.properties?.find((p) => p.key === "GoTerm")?.value ?? null })),
    ec,
    orderedLocusNames: (r.genes ?? []).flatMap((g) =>
      (g.orderedLocusNames ?? []).flatMap((o) => (o.value ? [o.value] : [])),
    ),
  };
}

export function parseDetailSearch(json: string): DetailEntry[] {
  const data = JSON.parse(json) as { results?: RawDetail[] };
  return (data.results ?? []).map(parseDetailEntry);
}

// ---------- 役割タグの対応表 ----------

export interface RoleTagMap {
  version: string;
  /** ユーザーが承認した日。null なら下書き(build はタグを付けない) */
  approved: string | null;
  unknownTag: string;
  /** 未分類の ID(URL に入る。P5-1b。DESIGN.md 7.11) */
  unknownTagId?: string;
  /** GO の穴埋め(Q-24)で外す「GO → タグ」の組(B1 のうち意味の合わないもの) */
  goExcluded?: { go: string; tag: string; reason: string }[];
  /** fallback のタグは、ほかのタグが1つも当たらないときだけ付ける(例「酵素(その他)」) */
  tags: {
    /** URL に入れる変わりにくい番号(英字と -)。日本語の名前を直しても変えない(P5-1b) */
    id?: string;
    tag: string;
    keywords: string[];
    /**
     * GO の穴埋め(`role_tags_go`)に使う GO。作り物: npm run role-tag-go が、キーワードの GO(data/keyword-go.json、B1)から
     * goExcluded を除き、goManual を足して書く(Q-24・Q-29)。`role_tags` には使わない
     */
    go: string[];
    /** 手で選んだ GO(B2。Q-29、2026-12-08 承認)。name は UniProt の GO の名前(照合用) */
    goManual?: { go: string; name: string }[];
    fallback?: boolean;
    /** このタグ(tag)が当たったときは付けない。ただし unlessKeywords のどれかがあれば付ける(例: 転写制御があれば転写は付けない) */
    suppressedBy?: { tag: string; unlessKeywords: string[] };
  }[];
}

type MapTag = RoleTagMap["tags"][number];

/** suppressedBy の決まり: そのタグ(suppressedBy.tag)も当たったら外す。ただし unlessKeywords のどれかがあれば残す */
function applySuppression(hits: MapTag[], also: ReadonlySet<string>, kw: ReadonlySet<string>): MapTag[] {
  const names = new Set([...hits.map((t) => t.tag), ...also]);
  return hits.filter(
    (t) => !t.suppressedBy || !names.has(t.suppressedBy.tag) || t.suppressedBy.unlessKeywords.some((k) => kw.has(k)),
  );
}

/**
 * `role_tags`: キーワードの ID がそのまま一致したタグを、表の順に返す。GO は使わない(GO は mapGoTags の穴埋めだけ。Q-24)。
 * ふつうのタグが当たらなければ fallback のタグ、それも当たらなければ unknownTag だけ。
 */
export function mapRoleTags(map: RoleTagMap, keywords: readonly Keyword[]): string[] {
  const kw = new Set(keywords.map((k) => k.id));
  const hits = applySuppression(
    map.tags.filter((t) => t.keywords.some((k) => kw.has(k))),
    new Set(),
    kw,
  );
  const main = hits.filter((t) => !t.fallback).map((t) => t.tag);
  const fallback = hits.filter((t) => t.fallback).map((t) => t.tag);
  if (main.length > 0) return [...new Set(main)];
  if (fallback.length > 0) return [...new Set(fallback)];
  return [map.unknownTag];
}

/**
 * `role_tags_go`(GO の穴埋め。Q-24・Q-29): role_tags が未分類なら GO から(ふつうのタグ、なければ予備のタグ)、
 * 予備のタグだけなら GO からふつうのタグだけ。ふつうのタグがあれば空。GO の番号がそのまま一致したものだけ(親子はたどらない)
 */
export function mapGoTags(
  map: RoleTagMap,
  roleTags: readonly string[],
  keywords: readonly Keyword[],
  go: readonly GoTerm[],
): string[] {
  const fallbackNames = new Set(map.tags.filter((t) => t.fallback).map((t) => t.tag));
  const base = roleTags.filter((t) => t !== map.unknownTag);
  if (base.some((t) => !fallbackNames.has(t))) return [];
  const kw = new Set(keywords.map((k) => k.id));
  const gs = new Set(go.map((g) => g.id));
  const hits = applySuppression(
    map.tags.filter((t) => t.go.some((g) => gs.has(g))),
    new Set(base),
    kw,
  );
  const main = [...new Set(hits.filter((t) => !t.fallback).map((t) => t.tag))];
  if (base.length > 0 || main.length > 0) return main;
  return [...new Set(hits.filter((t) => t.fallback).map((t) => t.tag))];
}

/** 遺伝子のタグ(索引・パネル・突き合わせで同じ): role_tags(未分類を除く)と role_tags_go の和。空なら未分類 */
export function geneTags(unknownTag: string, roleTags: readonly string[], goTags: readonly string[]): string[] {
  const out = [...new Set([...roleTags.filter((t) => t !== unknownTag), ...goTags])];
  return out.length > 0 ? out : [unknownTag];
}

/** UniProt のキーワードの項目にある GO(data/keyword-go.json。B1 の材料) */
export interface KeywordGoDoc {
  note: string;
  source: string;
  release: string | null;
  retrievedAt: string;
  keywords: Record<string, { name: string; go: { id: string; name: string }[] }>;
}

/** 各タグの `go` を作る: キーワードの GO(B1)から goExcluded を除き、goManual を足す。並びは番号順 */
export function resolveTagGo(map: RoleTagMap, kwGo: KeywordGoDoc): Map<string, string[]> {
  const excluded = new Set((map.goExcluded ?? []).map((e) => `${e.go}|${e.tag}`));
  const out = new Map<string, string[]>();
  for (const t of map.tags) {
    const set = new Set<string>();
    for (const k of t.keywords) {
      const entry = kwGo.keywords[k];
      if (!entry) throw new Error(`data/keyword-go.json に ${k} がありません(npm run role-tag-go -- --fetch)`);
      for (const g of entry.go) if (!excluded.has(`${g.id}|${t.tag}`)) set.add(g.id);
    }
    for (const g of t.goManual ?? []) set.add(g.go);
    out.set(t.tag, [...set].sort());
  }
  return out;
}

/** タグの ID の形(英小文字・数字と -) */
export const TAG_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** 表の形の確認(タグの重複、番号の形、unknownTag が一覧にないこと) */
export function validateRoleTagMap(map: RoleTagMap): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();
  for (const t of map.tags) {
    if (seen.has(t.tag)) errors.push(`タグが重複しています: ${t.tag}`);
    seen.add(t.tag);
    for (const k of t.keywords) if (!/^KW-\d{4}$/.test(k)) errors.push(`${t.tag}: キーワードの形が違います: ${k}`);
    for (const g of t.go) if (!/^GO:\d{7}$/.test(g)) errors.push(`${t.tag}: GO の番号の形が違います: ${g}`);
    for (const g of t.goManual ?? [])
      if (!/^GO:\d{7}$/.test(g.go)) errors.push(`${t.tag}: goManual の GO の番号の形が違います: ${g.go}`);
    if (t.keywords.length + t.go.length === 0) errors.push(`${t.tag}: 当てる番号がありません`);
    if (t.suppressedBy && !map.tags.some((x) => x.tag === t.suppressedBy?.tag)) {
      errors.push(`${t.tag}: suppressedBy のタグが一覧にありません: ${t.suppressedBy.tag}`);
    }
  }
  if (seen.has(map.unknownTag)) errors.push(`unknownTag(${map.unknownTag})は一覧に入れません`);
  for (const e of map.goExcluded ?? []) {
    if (!/^GO:\d{7}$/.test(e.go)) errors.push(`goExcluded の GO の番号の形が違います: ${e.go}`);
    if (!seen.has(e.tag)) errors.push(`goExcluded のタグが一覧にありません: ${e.tag}`);
  }
  // タグの ID(P5-1b): 付けるなら全部に付け、重ならず、英字と - の形
  if (map.tags.some((t) => t.id !== undefined) || map.unknownTagId !== undefined) {
    const ids = new Set<string>();
    for (const id of [...map.tags.map((t) => t.id), map.unknownTagId]) {
      if (id === undefined) errors.push("ID のないタグがあります(付けるなら全部に付けます)");
      else if (!TAG_ID.test(id)) errors.push(`ID の形が違います: ${id}`);
      else if (ids.has(id)) errors.push(`ID が重複しています: ${id}`);
      if (id !== undefined) ids.add(id);
    }
  }
  return errors;
}

// ---------- 項目の組み立て ----------

export type FieldMethod = "verbatim" | "mapped" | "auto_summary";
export type FieldCheck = "unchecked" | "spot_checked" | "flagged";

export interface FieldRow {
  field: string;
  value: unknown;
  sourceDb: "uniprot" | "ncbi" | "go" | "derived";
  sourceId: string | null;
  sourceRelease: string | null;
  retrievedAt: string;
  method: FieldMethod;
  derivedFrom: string | null;
  check: FieldCheck;
}

export interface GeneAnnotation {
  strainId: string;
  repliconId: string;
  locusTag: string;
  symbol: string | null;
  fields: FieldRow[];
}

export interface BuildContext {
  uniprotRelease: string;
  uniprotRetrievedAt: string;
  ncbi: { accession: string; updateDate: string; retrievedAt: string };
  /** 承認済みの対応表。null ならタグを付けない */
  roleTags: RoleTagMap | null;
  /** basic(名前・UniProt・役割タグだけ): 原文(function_en)と要約を入れない(SPEC.md 7章、DESIGN.md 7.12) */
  basic?: boolean;
}

export interface SummaryEntry {
  text: string;
  check?: FieldCheck;
}

/**
 * 同じ UniProt の項目にまとめられた、同じ株のほかの遺伝子の番号(同じ配列のコピー)。
 * Ordered locus names のうち、その株の遺伝子の番号として実在するものだけ(JW 番号などは外す)
 */
export function sharedLoci(
  entry: DetailEntry,
  self: readonly string[],
  strainLocusTags: ReadonlySet<string>,
): string[] {
  const me = new Set(self);
  return [...new Set(entry.orderedLocusNames.filter((n) => !me.has(n) && strainLocusTags.has(n)))].sort();
}

export function buildGeneAnnotation(
  gene: Selected & { product: string | null; sharedLoci?: string[] },
  entry: DetailEntry | null,
  summary: SummaryEntry | null,
  ctx: BuildContext,
): GeneAnnotation {
  const fields: FieldRow[] = [];
  const up = (field: string, value: unknown) =>
    fields.push({
      field,
      value,
      sourceDb: "uniprot",
      sourceId: entry?.accession ?? null,
      sourceRelease: ctx.uniprotRelease,
      retrievedAt: ctx.uniprotRetrievedAt,
      method: "verbatim",
      derivedFrom: null,
      check: "unchecked",
    });
  if (entry) {
    up("uniprot_id", entry.accession);
    up("uniprot_reviewed", entry.reviewed);
    if (entry.proteinName) up("protein_name_en", entry.proteinName);
    if (entry.functionText && !ctx.basic) up("function_en", entry.functionText);
    if (entry.keywords.length > 0) up("keywords", entry.keywords);
    if (entry.go.length > 0) up("go_ids", entry.go);
    if (entry.ec.length > 0) up("ec", entry.ec);
    if (gene.sharedLoci && gene.sharedLoci.length > 0) up("uniprot_shared_loci", gene.sharedLoci);
  }
  if (gene.product) {
    fields.push({
      field: "product_ncbi",
      value: gene.product,
      sourceDb: "ncbi",
      sourceId: ctx.ncbi.accession,
      sourceRelease: ctx.ncbi.updateDate,
      retrievedAt: ctx.ncbi.retrievedAt,
      method: "verbatim",
      derivedFrom: null,
      check: "unchecked",
    });
  }
  // タグは UniProt がある遺伝子だけ(SPEC.md 7章。UniProt がなければ付けない)
  if (entry && ctx.roleTags) {
    for (const row of roleTagRows(ctx.roleTags, entry.keywords, entry.go, entry.accession, ctx.uniprotRetrievedAt))
      fields.push(row);
  }
  if (summary && entry?.functionText && !ctx.basic) {
    fields.push({
      field: "summary_ja",
      value: summary.text,
      sourceDb: "derived",
      sourceId: entry.accession,
      sourceRelease: ctx.uniprotRelease,
      retrievedAt: ctx.uniprotRetrievedAt,
      method: "auto_summary",
      derivedFrom: "function_en",
      check: summary.check ?? "unchecked",
    });
  }
  return { strainId: gene.strainId, repliconId: gene.repliconId, locusTag: gene.locusTag, symbol: gene.symbol, fields };
}

/** role_tags(キーワードから)と、当たれば role_tags_go(GO の穴埋め)の項目 */
export function roleTagRows(
  map: RoleTagMap,
  keywords: readonly Keyword[],
  go: readonly GoTerm[],
  accession: string,
  retrievedAt: string,
): FieldRow[] {
  const release = `role-tag-map ${map.version}`;
  const roleTags = mapRoleTags(map, keywords);
  const goTags = mapGoTags(map, roleTags, keywords, go);
  const row = (field: string, value: string[], derivedFrom: string): FieldRow => ({
    field,
    value,
    sourceDb: "derived",
    sourceId: accession,
    sourceRelease: release,
    retrievedAt,
    method: "mapped",
    derivedFrom,
    check: "unchecked",
  });
  return [
    row("role_tags", roleTags, "keywords"),
    ...(goTags.length > 0 ? [row("role_tags_go", goTags, "go_ids")] : []),
  ];
}

// ---------- 要約の確認 ----------

export const SUMMARY_MAX_CHARS = 200;

/** 英字・数字のかたまり(記号で切る。例 "N5-CAIR" → N5、CAIR。"3'-5'" → 3、5) */
export function asciiTokens(text: string): string[] {
  return [...text.matchAll(/[A-Za-z0-9]+/g)].map((m) => m[0]);
}

/** 要約の問題の一覧(空なら問題なし) */
export function checkSummary(summary: string, source: string | null): string[] {
  const problems: string[] = [];
  if (!source) return ["原文(function_en)がないのに要約がある"];
  if ([...summary].length > SUMMARY_MAX_CHARS)
    problems.push(`${SUMMARY_MAX_CHARS}字を超える(${[...summary].length}字)`);
  const sentences = summary.split("。").filter((s) => s.trim() !== "").length;
  if (sentences < 1 || sentences > 3) problems.push(`文の数が1〜3でない(${sentences})`);
  // 要約の英字・数字のかたまりは、原文のかたまりとそのまま一致しなければならない(部分一致は数えない。"23S" の中の "2" など)
  const known = new Set(asciiTokens(source).map((t) => t.toLowerCase()));
  for (const t of new Set(asciiTokens(summary))) {
    if (!known.has(t.toLowerCase())) problems.push(`原文にない語・数字: ${t}`);
  }
  return problems;
}

// ---------- SQL ----------

const q = (v: string | null): string => (v === null ? "null" : `'${v.replace(/'/g, "''")}'`);

/** 1つのファイルの大きさの上限(SQL Editor に貼る。タスク5.5a で 212 KB の1ファイルが本番に入らなかったため、分ける) */
export const SQL_PART_MAX_BYTES = 50_000;

const keyList = (genes: readonly GeneAnnotation[]) =>
  genes.map((g) => `(${q(g.strainId)}, ${q(g.locusTag)})`).join(", ");

const fieldRow = (g: GeneAnnotation, f: FieldRow) =>
  `  (${q(g.strainId)}, ${q(g.locusTag)}, ${q(f.field)}, ${q(JSON.stringify(f.value))}::jsonb, ${q(f.sourceDb)}, ` +
  `${q(f.sourceId)}, ${q(f.sourceRelease)}, ${q(f.retrievedAt)}, ${q(f.method)}, ${q(f.derivedFrom)}, ${q(f.check)})`;

/** 流したあとに SQL Editor で見る確認の問い合わせ(バッチの遺伝子と項目の件数) */
export function countQuery(batchId: string): string {
  return (
    `select (select count(*) from public.gene_annotations where batch_id = ${q(batchId)}) as 遺伝子, ` +
    `(select count(*) from public.gene_annotation_fields f join public.gene_annotations a using (strain_id, locus_tag) ` +
    `where a.batch_id = ${q(batchId)}) as 項目;`
  );
}

/** 遺伝子の行の SQL(バッチにない古い行は消し、あるものは入れ直す。項目は消さない) */
function geneRowsSql(batchId: string, genes: readonly GeneAnnotation[]): string {
  const out = [
    `delete from public.gene_annotations where batch_id = ${q(batchId)}` +
      (genes.length > 0 ? ` and (strain_id, locus_tag) not in (${keyList(genes)})` : "") +
      ";",
  ];
  if (genes.length > 0) {
    out.push(
      "insert into public.gene_annotations (strain_id, locus_tag, replicon_id, tier, batch_id) values\n" +
        genes
          .map((g) => `  (${q(g.strainId)}, ${q(g.locusTag)}, ${q(g.repliconId)}, 'auto', ${q(batchId)})`)
          .join(",\n") +
        "\non conflict (strain_id, locus_tag) do update set replicon_id = excluded.replicon_id, tier = excluded.tier, " +
        "batch_id = excluded.batch_id, updated_at = now();",
    );
  }
  return out.join("\n");
}

/** 項目の行の SQL(その遺伝子の項目を消してから入れる) */
function fieldRowsSql(group: readonly GeneAnnotation[]): string {
  const rows = group.flatMap((g) => g.fields.map((f) => fieldRow(g, f)));
  const del = `delete from public.gene_annotation_fields where (strain_id, locus_tag) in (${keyList(group)});`;
  if (rows.length === 0) return del;
  return (
    del +
    "\ninsert into public.gene_annotation_fields " +
    '(strain_id, locus_tag, field, value, source_db, source_id, source_release, retrieved_at, method, derived_from, "check") values\n' +
    rows.join(",\n") +
    ";"
  );
}

/** 遺伝子を、項目の SQL が budget バイト以下になるまとまりに分ける */
function fieldGroups(genes: readonly GeneAnnotation[], budget: number): GeneAnnotation[][] {
  const groups: GeneAnnotation[][] = [];
  let group: GeneAnnotation[] = [];
  for (const g of genes) {
    const next = [...group, g];
    if (group.length > 0 && Buffer.byteLength(fieldRowsSql(next)) > budget) {
      groups.push(group);
      group = [g];
    } else {
      group = next;
    }
  }
  if (group.length > 0) groups.push(group);
  return groups;
}

/** 見出し・確認の問い合わせに取っておく分 */
const SQL_OVERHEAD = 1_500;

/**
 * Supabase の SQL Editor で流す SQL を、順に流すファイルに分ける(SPEC.md 7章)。
 * - 1つ目: 遺伝子の行(バッチにない古い行は消し、あるものは入れ直す。項目は消さない)
 * - 2つ目から: 項目の行を、遺伝子ごとにまとめて maxBytes 以下に分ける(その遺伝子の項目を消してから入れる)
 * - begin/commit は書かない。SQL Editor は1回の実行をまとめて流し、全部通れば確定、失敗すれば全部取り消してエラーを出す
 * - どのファイルも、何度流しても同じ結果。最後に件数を表で返す(流したその場で確かめられる)
 */
export function toSqlParts(batchId: string, genes: readonly GeneAnnotation[], maxBytes = SQL_PART_MAX_BYTES): string[] {
  const bodies = [geneRowsSql(batchId, genes), ...fieldGroups(genes, maxBytes - SQL_OVERHEAD).map(fieldRowsSql)];
  return bodies.map((body, i) => {
    const sql = [
      `-- 全遺伝子の詳細 バッチ ${batchId}  ファイル ${i + 1} / ${bodies.length}(scripts/annotations.ts sql が作った。手で直さない)`,
      `-- 1 から順に流す。どのファイルも、何度流しても同じ結果。全部を流したあとの件数は、最後の表の値で確かめる`,
      body,
      `-- 確かめ(全部を流し終えたら 遺伝子 ${genes.length}、項目 ${genes.reduce((n, g) => n + g.fields.length, 0)})`,
      countQuery(batchId),
    ].join("\n");
    if (Buffer.byteLength(sql) > maxBytes) throw new Error(`SQL のファイル ${i + 1} が ${maxBytes} バイトを超えます`);
    return sql + "\n";
  });
}

/** 表全体の件数(いくつものバッチをまとめて流すときの確かめ。visitor_genes は別の表なので数えない) */
export const TOTALS_QUERY =
  "select (select count(*) from public.gene_annotations) as 遺伝子の累計, " +
  "(select count(*) from public.gene_annotation_fields) as 項目の累計;";

/** 本番の表の中身の写し(遺伝子 → バッチと項目の数)。期待件数を出すのに使う */
export type DbState = Map<string, { batchId: string; fields: number }>;

const geneKey = (g: { strainId: string; locusTag: string }) => `${g.strainId}/${g.locusTag}`;

/** annotations.json の遺伝子から、表の中身の写しを作る */
export function stateOf(batches: readonly { batchId: string; genes: readonly GeneAnnotation[] }[]): DbState {
  const s: DbState = new Map();
  for (const b of batches) for (const g of b.genes) s.set(geneKey(g), { batchId: b.batchId, fields: g.fields.length });
  return s;
}

const totalsOf = (s: DbState) => ({
  genes: s.size,
  fields: [...s.values()].reduce((n, v) => n + v.fields, 0),
});

export interface SqlBundleFile {
  sql: string;
  batches: string[];
  /** このファイルを流したあとの表全体の件数 */
  expected: { genes: number; fields: number };
}

/**
 * いくつものバッチを、順に流すファイルにまとめる(5.5b。SPEC.md 7章、DESIGN.md 5.2)。
 * 中身の単位は toSqlParts と同じ(バッチごとに遺伝子の行 → 項目のまとまり)で、順番を変えずに maxBytes まで詰める。
 * どの単位も何度流しても同じ結果なので、どのファイルも何度流しても同じ結果になる。
 * 各ファイルの最後で表全体の件数を返す。期待件数は、流す前の表の中身(before)から順に当てはめて出す
 * (遺伝子の行を消すと、その項目も消える: on delete cascade)。
 */
export function toSqlBundle(
  batches: readonly { batchId: string; genes: readonly GeneAnnotation[] }[],
  opts: { maxBytes: number; title: string; before: DbState },
): SqlBundleFile[] {
  const budget = opts.maxBytes - SQL_OVERHEAD;
  const state: DbState = new Map(opts.before);
  // 1ファイルは「まとまり」の並び。遺伝子の行のまとまり(バッチごとに1つ)と、項目のまとまり(同じバッチの遺伝子をいくつか)。
  // 項目は遺伝子1つずつ詰めるので、ファイルの残りの大きさを無駄にしない
  type Unit = { batchId: string; kind: "genes" | "fields"; genes: GeneAnnotation[]; body: string };
  const files: { units: Unit[]; size: number }[] = [];
  let cur: { units: Unit[]; size: number } = { units: [], size: 0 };
  const close = () => {
    if (cur.units.length > 0) files.push(cur);
    cur = { units: [], size: 0 };
  };
  const tooBig = (batchId: string, body: string) => {
    if (Buffer.byteLength(body) > budget)
      throw new Error(`バッチ ${batchId} の SQL のまとまりが ${budget} バイトを超えます(上限を上げる)`);
  };
  for (const b of batches) {
    const body = geneRowsSql(b.batchId, b.genes);
    tooBig(b.batchId, body);
    if (cur.size + Buffer.byteLength(body) + 1 > budget) close();
    cur.units.push({ batchId: b.batchId, kind: "genes", genes: [...b.genes], body });
    cur.size += Buffer.byteLength(body) + 1;
    for (const g of b.genes) {
      const last = cur.units[cur.units.length - 1];
      if (last && last.kind === "fields" && last.batchId === b.batchId) {
        const trial = fieldRowsSql([...last.genes, g]);
        const size = cur.size - Buffer.byteLength(last.body) + Buffer.byteLength(trial);
        if (size <= budget) {
          last.genes.push(g);
          last.body = trial;
          cur.size = size;
          continue;
        }
      }
      const one = fieldRowsSql([g]);
      tooBig(b.batchId, one);
      if (cur.size + Buffer.byteLength(one) + 1 > budget) close();
      cur.units.push({ batchId: b.batchId, kind: "fields", genes: [g], body: one });
      cur.size += Buffer.byteLength(one) + 1;
    }
  }
  close();

  const apply = (u: Unit) => {
    if (u.kind === "genes") {
      const keys = new Set(u.genes.map(geneKey));
      for (const [k, v] of state) if (v.batchId === u.batchId && !keys.has(k)) state.delete(k);
      for (const g of u.genes) {
        const c = state.get(geneKey(g));
        state.set(geneKey(g), { batchId: u.batchId, fields: c?.fields ?? 0 });
      }
    } else {
      for (const g of u.genes) state.set(geneKey(g), { batchId: u.batchId, fields: g.fields.length });
    }
  };

  return files.map((f, i) => {
    for (const u of f.units) apply(u);
    const expected = totalsOf(state);
    const names = [...new Set(f.units.map((u) => u.batchId))];
    const sql = [
      `-- ${opts.title}  ファイル ${i + 1} / ${files.length}(バッチ: ${names.join(", ")})(scripts/annotations.ts sql が作った。手で直さない)`,
      `-- 1 から順に流す。どのファイルも、何度流しても同じ結果。最後の表の値を manifest.json の期待件数と比べる`,
      ...f.units.map((u) => u.body),
      `-- 確かめ(このファイルまで流したら 遺伝子の累計 ${expected.genes}、項目の累計 ${expected.fields})`,
      TOTALS_QUERY,
    ].join("\n");
    if (Buffer.byteLength(sql) > opts.maxBytes)
      throw new Error(`SQL のファイル ${i + 1} が ${opts.maxBytes} バイトを超えます`);
    return { sql: sql + "\n", batches: names, expected };
  });
}

/** 役割タグの作り直し(retag)で入れ直す項目(Q-24・Q-29) */
export const RETAG_FIELDS = ["role_tags", "role_tags_go"] as const;

/**
 * 役割タグの作り直しを本番に入れる SQL(Q-24・Q-29。DESIGN.md 7.11)。変わる遺伝子だけ。
 * - 1つ目のファイルの最初で、全遺伝子の role_tags の出典の版と derived_from を直す(値は変えない。preamble)
 * - 変わる遺伝子(genes。項目は role_tags・role_tags_go だけを持つ)ごとに、その2項目を消してから入れる
 * - どのファイルも、何度流しても同じ結果。各ファイルの最後で表全体の件数を返す
 * oldRows は、流す前の本番にある、その遺伝子の role_tags・role_tags_go の行の数
 */
export function toSqlRetag(
  genes: readonly GeneAnnotation[],
  opts: {
    maxBytes: number;
    title: string;
    preamble: string;
    before: { genes: number; fields: number };
    oldRows: (g: GeneAnnotation) => number;
  },
): { sql: string; genes: number; expected: { genes: number; fields: number } }[] {
  const fieldList = RETAG_FIELDS.map((f) => q(f)).join(", ");
  const unitSql = (group: readonly GeneAnnotation[]) => {
    const rows = group.flatMap((g) => g.fields.map((f) => fieldRow(g, f)));
    const del = `delete from public.gene_annotation_fields where field in (${fieldList}) and (strain_id, locus_tag) in (${keyList(group)});`;
    return (
      del +
      "\ninsert into public.gene_annotation_fields " +
      '(strain_id, locus_tag, field, value, source_db, source_id, source_release, retrieved_at, method, derived_from, "check") values\n' +
      rows.join(",\n") +
      ";"
    );
  };
  for (const g of genes)
    for (const f of g.fields)
      if (!(RETAG_FIELDS as readonly string[]).includes(f.field))
        throw new Error(`${g.strainId}/${g.locusTag}: retag の SQL に ${f.field} は入れない`);
  // 遺伝子を順に、ファイルの大きさに収まるだけ詰める(1ファイル = 消して入れるまとまり1つ)
  const budget = opts.maxBytes - SQL_OVERHEAD - Buffer.byteLength(opts.preamble);
  const groups: GeneAnnotation[][] = [];
  let group: GeneAnnotation[] = [];
  for (const g of genes) {
    if (group.length > 0 && Buffer.byteLength(unitSql([...group, g])) > budget) {
      groups.push(group);
      group = [g];
    } else group.push(g);
  }
  if (group.length > 0) groups.push(group);
  let fields = opts.before.fields;
  return groups.map((grp, i) => {
    fields += grp.reduce((n, g) => n + g.fields.length - opts.oldRows(g), 0);
    const expected = { genes: opts.before.genes, fields };
    const sql = [
      `-- ${opts.title}  ファイル ${i + 1} / ${groups.length}(遺伝子 ${grp.length})(scripts/annotations.ts sql-retag が作った。手で直さない)`,
      `-- 1 から順に流す。どのファイルも、何度流しても同じ結果。最後の表の値を manifest.json の期待件数と比べる`,
      ...(i === 0 ? [opts.preamble] : []),
      unitSql(grp),
      `-- 確かめ(このファイルまで流したら 遺伝子の累計 ${expected.genes}、項目の累計 ${expected.fields})`,
      TOTALS_QUERY,
    ].join("\n");
    if (Buffer.byteLength(sql) > opts.maxBytes)
      throw new Error(`SQL のファイル ${i + 1} が ${opts.maxBytes} バイトを超えます`);
    return { sql: sql + "\n", genes: grp.length, expected };
  });
}
