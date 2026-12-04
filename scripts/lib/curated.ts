// 人が書いたデータ(data/genes_initial.json)に、機械で作る項目だけを書き込む(DESIGN.md 7.5 (2))。

import type { GeneratedGene } from "./verify.js";

export interface CuratedDoc {
  genes: CuratedGene[];
  [key: string]: unknown;
}

export interface CuratedGene {
  symbol: string;
  /** プラスミドの遺伝子がある株では必須(DESIGN.md 7.10) */
  repliconId?: string;
  uniprotId?: string | null;
  locusTag?: string | null;
  [key: string]: unknown;
}

export interface CuratedResult {
  doc: CuratedDoc;
  /** 失敗(終了コード1にするもの) */
  failures: string[];
  /** 人が判断すべきでない、記録だけの注意 */
  notes: string[];
  matched: { symbol: string; locusTag: string; gene: GeneratedGene }[];
}

/** 機械で書き込む項目。これ以外の項目には触れない */
export const MACHINE_KEYS = [
  "locusTag",
  "synonyms",
  "position",
  "positionCheck",
  "positionSource",
  "uniprotCheck",
  "checkNotes",
] as const;

/** 1本の DNA 分子の、機械で作った遺伝子 */
export interface CuratedSource {
  generated: GeneratedGene[];
  failedTags: ReadonlySet<string>;
  /** 例 "NC_000913.3 / 2026-12-03" */
  positionSource: string;
}

/** DNA 分子1本だけの株(MG1655)。人のデータの遺伝子は、すべてこの DNA 分子のもの */
export function applyToCurated(
  doc: CuratedDoc,
  generated: GeneratedGene[],
  failedTags: ReadonlySet<string>,
  positionSource: string,
): CuratedResult {
  return applyWith(doc, () => ({ generated, failedTags, positionSource }));
}

/** DNA 分子が複数の株。人のデータの各遺伝子の repliconId で、どの DNA 分子かを決める */
export function applyToCuratedByReplicon(doc: CuratedDoc, sources: ReadonlyMap<string, CuratedSource>): CuratedResult {
  return applyWith(doc, (cg) => {
    if (!cg.repliconId) return "repliconId がありません";
    return sources.get(cg.repliconId) ?? `DNA 分子 ${cg.repliconId} を取得していません`;
  });
}

function applyWith(doc: CuratedDoc, sourceOf: (cg: CuratedGene) => CuratedSource | string): CuratedResult {
  const failures: string[] = [];
  const notes: string[] = [];
  const matched: CuratedResult["matched"] = [];

  const indexes = new Map<CuratedSource, Map<string, GeneratedGene>>();
  const genes = doc.genes.map((cg) => {
    const src = sourceOf(cg);
    if (typeof src === "string") {
      failures.push(`${cg.symbol}: ${src}`);
      return cg;
    }
    const { generated, failedTags, positionSource } = src;
    let byTag = indexes.get(src);
    if (!byTag) {
      byTag = new Map(generated.map((g) => [g.locusTag, g]));
      indexes.set(src, byTag);
    }
    const found = findGene(cg, generated, byTag);
    if (typeof found === "string") {
      failures.push(`${cg.symbol}: ${found}`);
      return cg;
    }
    const g = found;
    matched.push({ symbol: cg.symbol, locusTag: g.locusTag, gene: g });

    const checkNotes = [...g.checkNotes];
    let uniprotCheck = g.uniprotCheck;
    const human = cg.uniprotId ?? null;
    if (human !== g.uniprotId) {
      // 人の UniProt ID は上書きしない。人が判断する
      uniprotCheck = "unchecked";
      const msg = `人のデータの UniProt ID(${human ?? "なし"})が、NCBI の番号(${g.uniprotId ?? "なし"})と違います`;
      checkNotes.push(msg);
      failures.push(`${cg.symbol}: ${msg}`);
    } else if (failedTags.has(g.locusTag)) {
      failures.push(`${cg.symbol}: UniProt との照合に失敗しました(${g.checkNotes.join(" / ")})`);
    }
    if (g.symbol !== cg.symbol) {
      notes.push(`${cg.symbol}: NCBI の遺伝子名は ${g.symbol ?? "なし"} です(別名で結びつけました)`);
    }

    const position: Record<string, unknown> = { start: g.start, end: g.end, strand: g.strand };
    if (g.segments) position.segments = g.segments;
    if (g.partial) position.partial = true;

    const values: Record<(typeof MACHINE_KEYS)[number], unknown> & { refSeqLocusTag?: string } = {
      locusTag: g.locusTag,
      synonyms: g.synonyms,
      position,
      positionCheck: g.positionCheck,
      positionSource,
      uniprotCheck,
      checkNotes,
    };
    // いまある項目は位置を変えずに値だけ差し替え、ない項目は末尾に足す
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(cg)) {
      out[k] = k in values ? values[k as keyof typeof values] : v;
    }
    for (const k of MACHINE_KEYS) {
      if (!(k in out)) out[k] = values[k];
    }
    // RefSeq の番号が別にある株だけ(DESIGN.md 7.10)
    if (g.refSeqLocusTag) out.refSeqLocusTag = g.refSeqLocusTag;
    else delete out.refSeqLocusTag;
    return out as CuratedGene;
  });

  return { doc: { ...doc, genes }, failures, notes, matched };
}

/** b番号 → 遺伝子名 → 別名 の順で探す。見つからない、または2つ以上なら理由の文字列を返す */
function findGene(
  cg: CuratedGene,
  generated: GeneratedGene[],
  byTag: Map<string, GeneratedGene>,
): GeneratedGene | string {
  if (cg.locusTag) {
    return byTag.get(cg.locusTag) ?? `b番号 ${cg.locusTag} が取得元にありません`;
  }
  const bySymbol = generated.filter((g) => g.symbol === cg.symbol);
  if (bySymbol.length === 1) return bySymbol[0]!;
  if (bySymbol.length > 1) {
    return `遺伝子名 ${cg.symbol} の候補が2つ以上あります(${bySymbol.map((g) => g.locusTag).join(", ")})`;
  }
  const bySyn = generated.filter((g) => g.synonyms.includes(cg.symbol));
  if (bySyn.length === 1) return bySyn[0]!;
  if (bySyn.length > 1) {
    return `別名 ${cg.symbol} の候補が2つ以上あります(${bySyn.map((g) => g.locusTag).join(", ")})`;
  }
  return `取得元に ${cg.symbol} が見つかりません`;
}

/** いまの書式(上の階層は字下げ、遺伝子は1件1行)で書き出す */
export function formatCurated(doc: CuratedDoc): string {
  const entries = Object.entries(doc).map(([k, v]) => {
    if (k === "genes" && Array.isArray(v)) {
      const lines = v.map((g) => "    " + inline(g));
      return `  ${JSON.stringify(k)}: [\n${lines.join(",\n")}\n  ]`;
    }
    const pretty = JSON.stringify(v, null, 2).replace(/\n/g, "\n  ");
    return `  ${JSON.stringify(k)}: ${pretty}`;
  });
  return `{\n${entries.join(",\n")}\n}\n`;
}

function inline(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(inline).join(", ")}]`;
  if (v !== null && typeof v === "object") {
    return `{${Object.entries(v)
      .map(([k, x]) => `${JSON.stringify(k)}: ${inline(x)}`)
      .join(", ")}}`;
  }
  return JSON.stringify(v);
}
