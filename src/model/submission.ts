// 訪問者の送信(タスク6-1。SPEC.md 6章、docs/DESIGN.md 5.3)の形と中身の確かめ。
// フォーム(src/map/SubmitDialog.tsx)と Worker(worker/index.ts)で同じものを使う。DOM や Vite には頼らない。
// 守りの本体はデータベースの関数と表の制約。ここは、使いやすさ(すぐ直せる)と、Worker での先回りの確かめ。

/** 文字数の上限(supabase/migrations の表の制約と同じ) */
export const LIMITS = {
  symbol: 20,
  proteinName: 100,
  alias: 50,
  description: 1000,
  sourceNote: 300,
  note: 1000,
  tagsMax: 3,
} as const;

/** 選べないタグ(SPEC.md Q-09) */
export const UNCLASSIFIED_TAG = "未分類";

export interface GeneDraft {
  strainId: string;
  repliconId: string;
  symbol: string;
  proteinName: string;
  alias: string;
  roleTags: string[];
  description: string;
  uniprotId: string;
  start: number | null;
  end: number | null;
  strand: "+" | "-" | "";
  sourceNote: string;
}

export interface NoteDraft {
  strainId: string;
  /** 宛先は locusTag(番号のある遺伝子)か visitorGeneId(訪問者の追加した遺伝子)のどちらか1つ。使わない方は ""(Q-54) */
  locusTag: string;
  visitorGeneId: string;
  note: string;
  sourceNote: string;
}

export type Submission =
  { kind: "gene"; gene: GeneDraft; turnstileToken: string } | { kind: "note"; note: NoteDraft; turnstileToken: string };

export interface FieldError {
  field: string;
  message: string;
}

/** 確かめに使う、株の DNA 分子とタグの語彙 */
export interface SubmissionContext {
  /** 株の id → その株の present な DNA 分子 */
  replicons: (strainId: string) => readonly { id: string; length: number }[];
  /** 選べるタグの名前(未分類を除く) */
  tagNames: ReadonlySet<string>;
}

// UniProt の番号の形(表の制約 uniprot_format と同じ)
const UNIPROT = /^([OPQ][0-9][A-Z0-9]{3}[0-9]|[A-NR-Z][0-9]([A-Z][A-Z0-9]{2}[0-9]){1,2})$/;
const LINK = /(https?:\/\/|www\.)/i;
const LOCUS = /^[A-Za-z0-9_.-]{1,40}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// 改行とタブ以外の制御文字
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

/** 前後の空白を取り、NFC にそろえる */
export const tidy = (s: string): string => s.normalize("NFC").trim();

const str = (v: unknown): string => (typeof v === "string" ? v : "");
const int = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) ? v : null);

/** 送られてきた JSON → 送信。形が違えば null(中身の確かめは validate*) */
export function parseSubmission(body: unknown): Submission | null {
  if (typeof body !== "object" || body === null) return null;
  const o = body as Record<string, unknown>;
  const turnstileToken = str(o.turnstileToken);
  if (o.kind === "gene" && typeof o.gene === "object" && o.gene !== null) {
    const g = o.gene as Record<string, unknown>;
    if (!Array.isArray(g.roleTags) || !g.roleTags.every((t) => typeof t === "string")) return null;
    const strand = g.strand === "+" || g.strand === "-" ? g.strand : "";
    return {
      kind: "gene",
      turnstileToken,
      gene: {
        strainId: str(g.strainId),
        repliconId: str(g.repliconId),
        symbol: str(g.symbol),
        proteinName: str(g.proteinName),
        alias: str(g.alias),
        roleTags: g.roleTags as string[],
        description: str(g.description),
        uniprotId: str(g.uniprotId),
        start: int(g.start),
        end: int(g.end),
        strand,
        sourceNote: str(g.sourceNote),
      },
    };
  }
  if (o.kind === "note" && typeof o.note === "object" && o.note !== null) {
    const n = o.note as Record<string, unknown>;
    return {
      kind: "note",
      turnstileToken,
      note: {
        strainId: str(n.strainId),
        locusTag: str(n.locusTag),
        visitorGeneId: str(n.visitorGeneId),
        note: str(n.note),
        sourceNote: str(n.sourceNote),
      },
    };
  }
  return null;
}

function text(
  errors: FieldError[],
  field: string,
  value: string,
  max: number,
  opts: { required?: boolean; links?: boolean; multiline?: boolean } = {},
) {
  const v = tidy(value);
  if (v === "") {
    if (opts.required) errors.push({ field, message: "入力してください" });
    return;
  }
  if ([...v].length > max) errors.push({ field, message: `${max}字までです(今 ${[...v].length}字)` });
  else if (!opts.links && LINK.test(v)) errors.push({ field, message: "リンクは「出典」の欄にだけ書けます" });
  else if (CONTROL.test(v) || (!opts.multiline && /[\r\n]/.test(v)))
    errors.push({ field, message: "使えない文字が入っています" });
}

/** 新しい遺伝子の確かめ。誤りがなければ [] */
export function validateGene(g: GeneDraft, ctx: SubmissionContext): FieldError[] {
  const errors: FieldError[] = [];
  const reps = ctx.replicons(g.strainId);
  const rep = reps.find((r) => r.id === g.repliconId);
  if (reps.length === 0) errors.push({ field: "strainId", message: "株を選んでください" });
  else if (!rep) errors.push({ field: "repliconId", message: "DNA 分子を選んでください" });
  text(errors, "symbol", g.symbol, LIMITS.symbol, { required: true });
  if (/\s/.test(tidy(g.symbol))) errors.push({ field: "symbol", message: "遺伝子名に空白は入れられません" });
  text(errors, "proteinName", g.proteinName, LIMITS.proteinName);
  text(errors, "alias", g.alias, LIMITS.alias);
  text(errors, "description", g.description, LIMITS.description, { multiline: true });
  text(errors, "sourceNote", g.sourceNote, LIMITS.sourceNote, { links: true, multiline: true });
  const uni = tidy(g.uniprotId);
  if (uni !== "" && !UNIPROT.test(uni))
    errors.push({ field: "uniprotId", message: "UniProt の番号の形ではありません(例 P00722)" });
  const tags = g.roleTags.map(tidy);
  if (tags.length === 0) errors.push({ field: "roleTags", message: "タグを1つ以上選んでください" });
  else if (tags.length > LIMITS.tagsMax)
    errors.push({ field: "roleTags", message: `タグは${LIMITS.tagsMax}個までです` });
  else if (new Set(tags).size !== tags.length) errors.push({ field: "roleTags", message: "同じタグが2回あります" });
  else if (tags.some((t) => t === UNCLASSIFIED_TAG || !ctx.tagNames.has(t)))
    errors.push({ field: "roleTags", message: "一覧にないタグです" });
  const max = rep?.length ?? Infinity;
  for (const [field, v] of [
    ["start", g.start],
    ["end", g.end],
  ] as const) {
    if (v === null) errors.push({ field, message: "入力してください(1 以上の整数)" });
    else if (v < 1 || v > max)
      errors.push({ field, message: `1〜${Number.isFinite(max) ? max.toLocaleString("ja-JP") : "?"} の範囲です` });
  }
  if (g.strand !== "+" && g.strand !== "-") errors.push({ field: "strand", message: "向きを選んでください" });
  return errors;
}

/** 補足の確かめ。誤りがなければ [] */
export function validateNote(n: NoteDraft, ctx: SubmissionContext): FieldError[] {
  const errors: FieldError[] = [];
  if (ctx.replicons(n.strainId).length === 0) errors.push({ field: "strainId", message: "株がありません" });
  const byLocus = n.locusTag !== "" && n.visitorGeneId === "" && LOCUS.test(n.locusTag);
  const byVisitor = n.locusTag === "" && UUID.test(n.visitorGeneId);
  if (!byLocus && !byVisitor) errors.push({ field: "locusTag", message: "遺伝子を選んでください" });
  text(errors, "note", n.note, LIMITS.note, { required: true, multiline: true });
  text(errors, "sourceNote", n.sourceNote, LIMITS.sourceNote, { links: true, multiline: true });
  return errors;
}

/** データベースの関数に渡す形(列の名前。空は null) */
export function geneRow(g: GeneDraft): Record<string, unknown> {
  const n = (s: string) => (tidy(s) === "" ? null : tidy(s));
  return {
    strain_id: g.strainId,
    replicon_id: g.repliconId,
    symbol: tidy(g.symbol),
    protein_name: n(g.proteinName),
    alias: n(g.alias),
    role_tags: g.roleTags.map(tidy),
    description: n(g.description),
    uniprot_id: n(g.uniprotId),
    pos_start: g.start,
    pos_end: g.end,
    strand: g.strand,
    source_note: n(g.sourceNote),
  };
}

export function noteRow(n: NoteDraft): Record<string, unknown> {
  return {
    strain_id: n.strainId,
    locus_tag: n.visitorGeneId === "" ? n.locusTag : null,
    visitor_gene_id: n.visitorGeneId === "" ? null : n.visitorGeneId.toLowerCase(),
    note: tidy(n.note),
    source_note: tidy(n.sourceNote) === "" ? null : tidy(n.sourceNote),
  };
}

/** 名前の重なりを比べるための形(大文字・小文字と全角・半角をそろえる) */
export const nameKey = (s: string): string => tidy(s).normalize("NFKC").toLowerCase();

/** 新しい遺伝子の名前・別名のうち、既にある名前の一覧(nameKey → 遺伝子の名前)と重なるもの */
export function duplicateOf(g: GeneDraft, known: ReadonlyMap<string, string>): string | null {
  for (const s of [g.symbol, g.alias]) {
    const k = nameKey(s);
    if (k !== "" && known.has(k)) return known.get(k)!;
  }
  return null;
}

/** Worker の答え */
export type SubmitResult =
  | { ok: true; id: string; dryRun: boolean }
  | {
      ok: false;
      code: "invalid" | "turnstile" | "limit_ip" | "limit_site" | "duplicate" | "not_ready" | "unknown_gene" | "error";
      errors?: FieldError[];
      /** duplicate のとき、重なった遺伝子の名前(既にある遺伝子)か id(訪問者の遺伝子) */
      duplicate?: { symbol?: string; id?: string };
    };

export interface SubmitStatus {
  /** 受け付けの準備ができているか(秘密の値と関数がある) */
  ready: boolean;
  /** プレビュー(試し送信だけ) */
  preview: boolean;
  /** サイト全体のその日の上限に達した */
  siteFull: boolean;
  /** Turnstile のサイトキー(公開してよい値) */
  siteKey: string | null;
}

/** 答えのコード → 画面の文 */
export function resultMessage(r: SubmitResult): string {
  if (r.ok)
    return r.dryRun ? "試し送信が通りました(プレビューなので保存していません)" : "送りました。ありがとうございます";
  switch (r.code) {
    case "invalid":
      return "入力に直すところがあります";
    case "turnstile":
      return "人による送信かを確かめられませんでした。もう一度お試しください";
    case "limit_ip":
      return "送信の回数が上限に達しました(1時間に5件・1日20件)。時間をおいてお試しください";
    case "limit_site":
      return "今日の受付は終わりました(サイト全体の上限)。明日またお試しください";
    case "duplicate":
      return "同じ名前の遺伝子が既にあります";
    case "unknown_gene":
      return "補足の宛先の遺伝子が見つかりません";
    case "not_ready":
      return "準備中です。まだ送れません";
    default:
      return "送れませんでした。時間をおいてお試しください";
  }
}
