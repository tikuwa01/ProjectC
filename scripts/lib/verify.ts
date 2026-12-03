// UniProt との照合(DESIGN.md 7.4 の (a)〜(d))と、照合状態の決定。

import type { ParsedGene } from "./genbank.js";
import type { Position } from "./location.js";
import type { UniProtEntry } from "./uniprot.js";

export type Check = "verified" | "unchecked";

export interface GeneratedGene {
  locusTag: string;
  symbol: string | null;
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

/**
 * @param lineage GenBank の生物(taxon)とその祖先の分類番号。UniProt の生物がこの中にあれば (c) は合格
 */
export function verifyGene(
  g: ParsedGene,
  entries: Map<string, UniProtEntry>,
  lineage: ReadonlySet<number>,
): VerifiedGene {
  const notes: string[] = [];
  const uniprotId = g.uniprotXrefs[0] ?? null;
  if (g.uniprotXrefs.length > 1) {
    notes.push(`NCBI に UniProt の番号が複数あります(${g.uniprotXrefs.join(", ")})。最初のものを使います`);
  }

  let uniprotCheck: Check = "unchecked";
  let status: GeneStatus;
  let nameMismatch = false;

  if (uniprotId === null) {
    notes.push(NOTE_NO_UNIPROT);
    status = "no-uniprot";
  } else {
    const e = entries.get(uniprotId);
    const failures: string[] = [];
    if (!e) {
      failures.push(`(a) UniProt に ${uniprotId} が見つかりません(古い番号の可能性)`);
    } else {
      if (!e.orderedLocusNames.includes(g.locusTag)) {
        failures.push(
          `(b) UniProt ${uniprotId} の Ordered locus names に ${g.locusTag} がありません(${e.orderedLocusNames.join(", ") || "なし"})`,
        );
      }
      if (e.taxonId === null || !lineage.has(e.taxonId)) {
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

  const gene: GeneratedGene = {
    locusTag: g.locusTag,
    symbol: g.symbol,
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
