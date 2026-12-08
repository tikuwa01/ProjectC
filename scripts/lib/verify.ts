// UniProt との照合(DESIGN.md 7.4 の (a)〜(d))と、照合状態の決定。

import type { ParsedGene } from "./genbank.js";
import type { Position } from "./location.js";
import type { UniProtEntry } from "./uniprot.js";

export type Check = "verified" | "unchecked";

export interface GeneratedGene {
  locusTag: string;
  /** NCBI の /locus_tag。locusTag と違う株だけ(DESIGN.md 7.10) */
  refSeqLocusTag?: string;
  symbol: string | null;
  /** 名前を UniProt から取ったときだけ "uniprot"(SPEC.md Q-30。株の uniprotSymbolFallback) */
  symbolSource?: "uniprot";
  synonyms: string[];
  start: number;
  end: number;
  strand: "+" | "-";
  segments?: Position["segments"];
  partial?: boolean;
  pseudo: boolean;
  product: string | null;
  proteinId: string | null;
  uniprotId: string | null;
  uniprotCheck: Check;
  positionCheck: Check;
  checkNotes: string[];
}

export type GeneStatus = "verified" | "no-uniprot" | "failed";

export interface VerifiedGene {
  gene: GeneratedGene;
  status: GeneStatus;
  /** (d) 遺伝子名が合わなかった(注意だけ) */
  nameMismatch: boolean;
}

export const NOTE_NO_UNIPROT = "UniProt の対応なし(NCBI の CDS に UniProt の番号が載っていない)";
export const NOTE_NO_UNIPROT_OLN = "UniProt の対応なし(この生物の UniProt の Ordered locus names にこの番号がない)";

/**
 * UniProt の番号をどこから得たか(DESIGN.md 7.10)。
 * - ncbi: NCBI の CDS の /db_xref(道 A、MG1655)
 * - uniprot-oln: UniProt 側の Ordered locus names を遺伝子の番号で引いた(道 B、PCC 6803)
 */
export type XrefSource = "ncbi" | "uniprot-oln";

/**
 * 道 B: その生物の UniProt の項目から、遺伝子の番号ごとの候補(reviewed を先、次に番号の順)を作る。
 * reviewed の候補が2つ以上ある番号は ambiguous に入れる(照合失敗にする)。
 */
export function xrefsByOrderedLocus(entries: Iterable<UniProtEntry>): {
  xrefs: Map<string, string[]>;
  ambiguous: Set<string>;
} {
  const byTag = new Map<string, UniProtEntry[]>();
  for (const e of entries) {
    for (const t of new Set(e.orderedLocusNames)) {
      const list = byTag.get(t) ?? [];
      list.push(e);
      byTag.set(t, list);
    }
  }
  const xrefs = new Map<string, string[]>();
  const ambiguous = new Set<string>();
  for (const [t, list] of byTag) {
    list.sort((a, b) =>
      a.reviewed !== b.reviewed
        ? a.reviewed
          ? -1
          : 1
        : a.accession < b.accession
          ? -1
          : a.accession > b.accession
            ? 1
            : 0,
    );
    xrefs.set(
      t,
      list.map((e) => e.accession),
    );
    if (list.filter((e) => e.reviewed).length > 1) ambiguous.add(t);
  }
  return { xrefs, ambiguous };
}

export interface VerifyOptions {
  source?: XrefSource;
  /** 道 B で、reviewed の候補が2つ以上あった */
  ambiguous?: boolean;
  /**
   * NCBI に遺伝子名がなく、UniProt と照合済みなら、UniProt の主な遺伝子名を symbol にする
   * (SPEC.md Q-30。株の uniprotSymbolFallback)
   */
  uniprotSymbolFallback?: boolean;
}

/**
 * @param lineage GenBank の生物(taxon)とその祖先の分類番号(UniProt の生物がこの中にあれば (c) は合格)、
 *   または (c) を判断する関数(亜株を許すときなど。DESIGN.md 7.10)
 */
export function verifyGene(
  g: ParsedGene,
  entries: Map<string, UniProtEntry>,
  lineage: ReadonlySet<number> | ((taxonId: number) => boolean),
  opts: VerifyOptions = {},
): VerifiedGene {
  const source = opts.source ?? "ncbi";
  const taxonOk = typeof lineage === "function" ? lineage : (t: number) => lineage.has(t);
  const notes: string[] = [];
  const uniprotId = g.uniprotXrefs[0] ?? null;
  if (g.uniprotXrefs.length > 1) {
    notes.push(
      source === "ncbi"
        ? `NCBI に UniProt の番号が複数あります(${g.uniprotXrefs.join(", ")})。最初のものを使います`
        : `UniProt に ${g.locusTag} の項目が複数あります(${g.uniprotXrefs.join(", ")})。reviewed を先に、最初のものを使います`,
    );
  }

  let uniprotCheck: Check = "unchecked";
  let status: GeneStatus;
  let nameMismatch = false;

  if (uniprotId === null) {
    notes.push(source === "ncbi" ? NOTE_NO_UNIPROT : NOTE_NO_UNIPROT_OLN);
    status = "no-uniprot";
  } else {
    const e = entries.get(uniprotId);
    const failures: string[] = [];
    if (opts.ambiguous)
      failures.push(`(b) UniProt の reviewed の項目のうち、${g.locusTag} を持つものが2つ以上あります`);
    if (!e) {
      failures.push(`(a) UniProt に ${uniprotId} が見つかりません(古い番号の可能性)`);
    } else {
      if (!e.orderedLocusNames.includes(g.locusTag)) {
        failures.push(
          `(b) UniProt ${uniprotId} の Ordered locus names に ${g.locusTag} がありません(${e.orderedLocusNames.join(", ") || "なし"})`,
        );
      }
      if (e.taxonId === null || !taxonOk(e.taxonId)) {
        failures.push(`(c) 生物種が合いません(UniProt の taxon ${e.taxonId ?? "なし"})`);
      }
      const ncbiNames = [g.symbol, ...g.synonyms].filter((x): x is string => !!x).map((x) => x.toLowerCase());
      const upNames = [...e.geneNames, ...e.geneSynonyms].map((x) => x.toLowerCase());
      if (!ncbiNames.some((n) => upNames.includes(n))) {
        nameMismatch = true;
        notes.push(
          `(d) 遺伝子名が UniProt と一致しません(UniProt: ${[...e.geneNames, ...e.geneSynonyms].join(", ") || "なし"})`,
        );
      } else if (g.symbol && !e.geneNames.map((x) => x.toLowerCase()).includes(g.symbol.toLowerCase())) {
        // 別名どうしでは一致するが、主な名前が違う(groL と groEL など)。失敗にはしない
        nameMismatch = true;
        notes.push(
          `(d) 主な遺伝子名が違います: NCBI ${g.symbol}、UniProt ${e.geneNames.join(", ") || "なし"}(別名では一致)`,
        );
      }
    }
    notes.push(...failures);
    if (failures.length === 0) {
      uniprotCheck = "verified";
      status = "verified";
    } else {
      status = "failed";
    }
  }

  // NCBI に名前がないときだけ、照合済みの UniProt の主な遺伝子名を使う(Q-30)
  const upSymbol =
    opts.uniprotSymbolFallback && !g.symbol && status === "verified" && uniprotId !== null
      ? (entries.get(uniprotId)?.geneNames[0] ?? null)
      : null;
  if (upSymbol) {
    // NCBI に名前がない、という (d) の注意は、出どころのメモに置き換える
    const i = notes.findIndex((n) => n.startsWith("(d)"));
    if (i >= 0) notes.splice(i, 1);
    nameMismatch = false;
    notes.push(`名前は UniProt から(NCBI に遺伝子名がないため。UniProt: ${upSymbol})`);
  }

  const gene: GeneratedGene = {
    locusTag: g.locusTag,
    ...(g.refSeqLocusTag ? { refSeqLocusTag: g.refSeqLocusTag } : {}),
    symbol: upSymbol ?? g.symbol,
    ...(upSymbol ? { symbolSource: "uniprot" as const } : {}),
    synonyms: g.synonyms,
    start: g.position.start,
    end: g.position.end,
    strand: g.position.strand,
    ...(g.position.segments ? { segments: g.position.segments } : {}),
    ...(g.position.partial ? { partial: true } : {}),
    pseudo: g.pseudo,
    product: g.product,
    proteinId: g.proteinId,
    uniprotId,
    uniprotCheck,
    // 位置は取得元から機械で取り出し、b番号で特定している
    positionCheck: "verified",
    checkNotes: notes,
  };
  return { gene, status, nameMismatch };
}
