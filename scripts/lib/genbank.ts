// GenBank 形式(flat file)を読み、gene と CDS を b番号(locus_tag)で結びつける。

import { parseLocation, type Position } from "./location.js";

export interface Feature {
  key: string;
  location: string;
  qualifiers: Map<string, string[]>;
}

export interface GenBankRecord {
  accession: string; // 例 NC_000913.3
  length: number;
  circular: boolean;
  taxonId: number | null;
  features: Feature[];
}

export interface ParsedGene {
  /** その株でよく使う遺伝子の番号(MG1655 は b番号、PCC 6803 は Kazusa の番号。DESIGN.md 7.10) */
  locusTag: string;
  /** NCBI の /locus_tag。locusTag と違うときだけ */
  refSeqLocusTag?: string;
  symbol: string | null;
  synonyms: string[];
  position: Position;
  pseudo: boolean;
  product: string | null;
  proteinId: string | null;
  /** CDS の /db_xref に載っている UniProt の番号(Swiss-Prot を先に) */
  uniprotXrefs: string[];
}

export interface GeneParseResult {
  genes: ParsedGene[];
  warnings: string[];
}

export function parseGenBank(text: string): GenBankRecord {
  const lines = text.split(/\r?\n/);
  const locus = lines.find((l) => l.startsWith("LOCUS"));
  if (!locus) throw new Error("GenBank 形式ではありません(LOCUS 行がない)");
  const lenMatch = /\s(\d+)\s+bp\s/.exec(locus);
  if (!lenMatch?.[1]) throw new Error(`LOCUS 行から長さを読めません: ${locus}`);
  const length = Number(lenMatch[1]);
  const circular = /\scircular\s/.test(locus);

  const version = lines.find((l) => l.startsWith("VERSION"));
  const accession = version?.split(/\s+/)[1];
  if (!accession) throw new Error("VERSION 行がありません");

  const features = parseFeatures(lines);
  const source = features.find((f) => f.key === "source");
  const taxon = source?.qualifiers
    .get("db_xref")
    ?.map((x) => /^taxon:(\d+)$/.exec(x)?.[1])
    .find((x) => x !== undefined);

  return { accession, length, circular, taxonId: taxon ? Number(taxon) : null, features };
}

function parseFeatures(lines: string[]): Feature[] {
  const start = lines.findIndex((l) => l.startsWith("FEATURES"));
  if (start === -1) return [];
  const features: Feature[] = [];
  let cur: { key: string; location: string; quals: [string, string][] } | null = null;
  let inQualifiers = false;

  const flush = () => {
    if (!cur) return;
    const qualifiers = new Map<string, string[]>();
    for (const [k, v] of cur.quals) {
      const list = qualifiers.get(k) ?? [];
      list.push(unquote(v));
      qualifiers.set(k, list);
    }
    features.push({ key: cur.key, location: cur.location, qualifiers });
  };

  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i] ?? "";
    if (/^\S/.test(line)) break; // ORIGIN、CONTIG など、次の区画
    if (line.trim() === "") continue;
    const keyMatch = /^ {5}(\S+)\s+(.*)$/.exec(line);
    if (keyMatch?.[1] && keyMatch[2] !== undefined) {
      flush();
      cur = { key: keyMatch[1], location: keyMatch[2].trim(), quals: [] };
      inQualifiers = false;
      continue;
    }
    if (!cur) continue;
    const body = line.slice(21);
    if (body.startsWith("/")) {
      inQualifiers = true;
      const eq = body.indexOf("=");
      if (eq === -1) cur.quals.push([body.slice(1).trim(), ""]);
      else cur.quals.push([body.slice(1, eq), body.slice(eq + 1)]);
    } else if (!inQualifiers) {
      cur.location += body.trim();
    } else {
      const last = cur.quals[cur.quals.length - 1];
      if (last) {
        // /translation は空白なしでつなぎ、それ以外は空白1つでつなぐ
        last[1] += last[0] === "translation" ? body.trim() : " " + body.trim();
      }
    }
  }
  flush();
  return features;
}

function unquote(v: string): string {
  const t = v.trim();
  if (t.length >= 2 && t.startsWith('"') && t.endsWith('"')) {
    return t.slice(1, -1).replace(/""/g, '"');
  }
  return t;
}

/** 遺伝子の番号をどの項目から取るか(株の locusTagSource。DESIGN.md 2.2・7.10) */
export type LocusTagSource = "locus_tag" | "old_locus_tag";

/** Kazusa の番号の形(sll0001、slr0611、ssl0020、smr0001 など)。PCC 6803 の locusTagPattern と同じ(テスト用の既定) */
export const KAZUSA_TAG = /^s[slm][lr]\d{4}$/;

export interface ExtractOptions {
  locusTagSource?: LocusTagSource;
  /** old_locus_tag のうち主な番号にするものの形(株の locusTagPattern。DESIGN.md 2.2)。省くと Kazusa の形 */
  locusTagPattern?: RegExp;
}

/** 産物名を読む RNA の領域の種類 */
const RNA_KEYS = new Set(["tRNA", "rRNA", "ncRNA", "tmRNA"]);

/** gene の項目を中心に、同じ b番号の CDS の情報を足す */
export function extractGenes(record: GenBankRecord, opts: ExtractOptions = {}): GeneParseResult {
  const source = opts.locusTagSource ?? "locus_tag";
  const pattern = opts.locusTagPattern ?? KAZUSA_TAG;
  const warnings: string[] = [];
  const cdsByTag = new Map<string, Feature[]>();
  // RNA の遺伝子の産物名(CDS がないとき)。SPEC.md 7章「UniProt がない遺伝子は NCBI の産物名だけ」(2026-12-06)
  const rnaProductByTag = new Map<string, string>();
  for (const f of record.features) {
    const tag = first(f, "locus_tag");
    if (!tag) continue;
    if (RNA_KEYS.has(f.key)) {
      const p = first(f, "product");
      if (p && !rnaProductByTag.has(tag)) rnaProductByTag.set(tag, p);
      continue;
    }
    if (f.key !== "CDS") continue;
    const list = cdsByTag.get(tag) ?? [];
    list.push(f);
    cdsByTag.set(tag, list);
  }

  const genes: ParsedGene[] = [];
  const seen = new Set<string>();
  for (const f of record.features) {
    if (f.key !== "gene") continue;
    const locusTag = first(f, "locus_tag");
    if (!locusTag) {
      warnings.push(`b番号(locus_tag)のない gene を飛ばしました: ${f.location}`);
      continue;
    }
    if (seen.has(locusTag)) {
      warnings.push(`同じ b番号の gene が2つ以上あります: ${locusTag}`);
      continue;
    }
    seen.add(locusTag);

    // old_locus_tag を使う株では、株の番号の形(locusTagPattern)のものを主な番号にする(なければ RefSeq の番号)
    let mainTag = locusTag;
    if (source === "old_locus_tag") {
      const olds = f.qualifiers.get("old_locus_tag") ?? [];
      const old = olds.find((t) => pattern.test(t));
      if (old) mainTag = old;
      else if (olds.length > 0)
        warnings.push(
          `${locusTag}: old_locus_tag が番号の形ではありません(${olds.join(", ")})。RefSeq の番号を使います`,
        );
    }

    const cdsList = cdsByTag.get(locusTag) ?? [];
    if (cdsList.length > 1) warnings.push(`${locusTag}: CDS が ${cdsList.length} 件あります。最初のものを使います`);
    const cds = cdsList[0];

    const xrefs = (cds?.qualifiers.get("db_xref") ?? [])
      .map((x) => /^UniProtKB\/(Swiss-Prot|TrEMBL):(\S+)$/.exec(x))
      .filter((m): m is RegExpExecArray => m !== null)
      .sort((a, b) => (a[1] === b[1] ? 0 : a[1] === "Swiss-Prot" ? -1 : 1))
      .map((m) => m[2]!);

    const proteinRaw = cds ? first(cds, "protein_id") : null;
    genes.push({
      locusTag: mainTag,
      ...(mainTag !== locusTag ? { refSeqLocusTag: locusTag } : {}),
      symbol: first(f, "gene"),
      synonyms: (f.qualifiers.get("gene_synonym") ?? [])
        .flatMap((s) => s.split(";"))
        .map((s) => s.trim())
        .filter((s) => s.length > 0),
      position: parseLocation(f.location, record.length),
      pseudo: f.qualifiers.has("pseudo") || f.qualifiers.has("pseudogene"),
      product: cds ? first(cds, "product") : (rnaProductByTag.get(locusTag) ?? null),
      proteinId: proteinRaw,
      uniprotXrefs: xrefs,
    });
  }

  if (source === "old_locus_tag") {
    const count = new Map<string, number>();
    for (const g of genes) count.set(g.locusTag, (count.get(g.locusTag) ?? 0) + 1);
    for (const g of genes) {
      if ((count.get(g.locusTag) ?? 0) > 1 && g.refSeqLocusTag) {
        warnings.push(
          `${g.refSeqLocusTag}: old_locus_tag ${g.locusTag} が2つ以上の gene にあります。RefSeq の番号を使います`,
        );
        g.locusTag = g.refSeqLocusTag;
        delete g.refSeqLocusTag;
      }
    }
  }

  genes.sort(
    (a, b) => a.position.start - b.position.start || (a.locusTag < b.locusTag ? -1 : a.locusTag > b.locusTag ? 1 : 0),
  );
  return { genes, warnings };
}

function first(f: Feature, name: string): string | null {
  return f.qualifiers.get(name)?.[0] ?? null;
}
