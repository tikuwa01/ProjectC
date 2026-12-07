// NCBI E-utilities から、要約・GenBank 本体・生物分類の系統を取る。.cache/ncbi/ に保存する。

import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { RateLimiter, fetchText } from "./http.js";

const EUTILS = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils";
/** E-utilities に名乗る名前(docs/DATA_SOURCES.md 5章。email は付けない) */
export const NCBI_TOOL = "projectc-fetch-genes";

export interface NcbiSummary {
  accession: string; // 版番号つき
  title: string;
  length: number;
  circular: boolean;
  /** 例 "chromosome"、"plasmid"(esummary の genome) */
  kind: string;
  /** NCBI の更新日(YYYY-MM-DD) */
  updateDate: string;
}

export interface NcbiFetchResult {
  summary: NcbiSummary;
  genbank: string;
  sha256: string;
  retrievedAt: string;
  /** 対象の生物と、その祖先の分類番号 */
  lineage: number[];
}

interface CacheMeta {
  summary: NcbiSummary;
  sha256: string;
  retrievedAt: string;
  taxonId: number | null;
  lineage: number[];
}

export interface NcbiOptions {
  cacheDir: string;
  offline: boolean;
  apiKey?: string;
}

export async function fetchNcbi(
  accessionArg: string,
  opts: NcbiOptions,
  taxonOf: (genbank: string) => number | null,
): Promise<NcbiFetchResult> {
  const base = join(opts.cacheDir, "ncbi");
  if (opts.offline) return readCache(base, accessionArg);

  const limiter = new RateLimiter(opts.apiKey ? 110 : 350);
  const key = `&tool=${NCBI_TOOL}` + (opts.apiKey ? `&api_key=${encodeURIComponent(opts.apiKey)}` : "");

  await limiter.wait();
  const sumRes = await fetchText(
    `${EUTILS}/esummary.fcgi?db=nuccore&id=${encodeURIComponent(accessionArg)}&retmode=json${key}`,
  );
  const summary = parseSummary(sumRes.body);
  if (!sameAccession(accessionArg, summary.accession)) {
    throw new Error(`要約の番号が指定と違います: 指定 ${accessionArg}、要約 ${summary.accession}`);
  }

  await limiter.wait();
  const gbRes = await fetchText(
    `${EUTILS}/efetch.fcgi?db=nuccore&id=${encodeURIComponent(summary.accession)}&rettype=gbwithparts&retmode=text${key}`,
  );
  const genbank = gbRes.body;
  if (!genbank.startsWith("LOCUS")) {
    throw new Error(`GenBank 形式が返ってきませんでした: ${genbank.slice(0, 200)}`);
  }

  const taxonId = taxonOf(genbank);
  let lineage: number[] = [];
  if (taxonId !== null) {
    await limiter.wait();
    const taxRes = await fetchText(`${EUTILS}/efetch.fcgi?db=taxonomy&id=${taxonId}${key}`);
    lineage = parseLineage(taxRes.body, taxonId);
  }

  const meta: CacheMeta = {
    summary,
    sha256: sha256(genbank),
    retrievedAt: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
    taxonId,
    lineage,
  };
  const dir = join(base, summary.accession);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, "record.gb"), genbank);
  await writeFile(join(dir, "meta.json"), JSON.stringify(meta, null, 2) + "\n");
  return { summary, genbank, sha256: meta.sha256, retrievedAt: meta.retrievedAt, lineage };
}

async function readCache(base: string, accessionArg: string): Promise<NcbiFetchResult> {
  let dirName = accessionArg;
  if (!accessionArg.includes(".")) {
    const names = await readdir(base).catch(() => [] as string[]);
    const matches = names.filter((n) => n.startsWith(accessionArg + ".")).sort();
    const latest = matches[matches.length - 1];
    if (!latest) throw new Error(`キャッシュがありません: ${accessionArg}(先に --offline なしで実行してください)`);
    dirName = latest;
  }
  const dir = join(base, dirName);
  const meta = JSON.parse(
    await readFile(join(dir, "meta.json"), "utf8").catch(() => {
      throw new Error(`キャッシュがありません: ${dirName}(先に --offline なしで実行してください)`);
    }),
  ) as CacheMeta;
  const genbank = await readFile(join(dir, "record.gb"), "utf8");
  if (sha256(genbank) !== meta.sha256) {
    throw new Error(`キャッシュのハッシュ値が記録と合いません: ${dir}`);
  }
  return { summary: meta.summary, genbank, sha256: meta.sha256, retrievedAt: meta.retrievedAt, lineage: meta.lineage };
}

export function parseSummary(json: string): NcbiSummary {
  const data = JSON.parse(json) as { result?: Record<string, unknown> & { uids?: string[] } };
  const uid = data.result?.uids?.[0];
  const item = uid ? (data.result?.[uid] as Record<string, unknown> | undefined) : undefined;
  if (!item || typeof item.accessionversion !== "string") {
    throw new Error(`要約を読み取れません: ${json.slice(0, 300)}`);
  }
  const update = String(item.updatedate ?? "").replace(/\//g, "-");
  return {
    accession: item.accessionversion,
    title: String(item.title ?? ""),
    length: Number(item.slen),
    circular: item.topology === "circular",
    kind: String(item.genome ?? ""),
    updateDate: update,
  };
}

/** taxonomy の XML から、対象とその祖先の分類番号を取り出す */
export function parseLineage(xml: string, taxonId: number): number[] {
  const ids = [...xml.matchAll(/<TaxId>(\d+)<\/TaxId>/g)].map((m) => Number(m[1]));
  if (!ids.includes(taxonId)) throw new Error(`分類の系統を読み取れません(taxon ${taxonId})`);
  return [...new Set(ids)].sort((a, b) => a - b);
}

function sameAccession(arg: string, actual: string): boolean {
  return arg.includes(".") ? arg === actual : actual.startsWith(arg + ".");
}

export function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

/**
 * 分類番号の系統(その番号と祖先)を NCBI の taxonomy で引く。.cache/ncbi/taxonomy/<番号>.json に保存する。
 * UniProt の生物が NCBI の生物の子孫(亜株)かを確かめるのに使う(DESIGN.md 7.10)。
 */
export async function fetchTaxonLineage(taxonId: number, opts: NcbiOptions): Promise<number[]> {
  const dir = join(opts.cacheDir, "ncbi", "taxonomy");
  const file = join(dir, `${taxonId}.json`);
  if (opts.offline) {
    const text = await readFile(file, "utf8").catch(() => {
      throw new Error(`分類のキャッシュがありません: ${file}(先に --offline なしで実行してください)`);
    });
    return (JSON.parse(text) as { lineage: number[] }).lineage;
  }
  const key = `&tool=${NCBI_TOOL}` + (opts.apiKey ? `&api_key=${encodeURIComponent(opts.apiKey)}` : "");
  await new RateLimiter(opts.apiKey ? 110 : 350).wait();
  const res = await fetchText(`${EUTILS}/efetch.fcgi?db=taxonomy&id=${taxonId}${key}`);
  const lineage = parseLineage(res.body, taxonId);
  await mkdir(dir, { recursive: true });
  await writeFile(file, JSON.stringify({ taxonId, lineage }) + "\n");
  return lineage;
}
