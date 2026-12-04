// UniProt の REST API で、エントリをまとめて引く。.cache/uniprot/ に保存する。

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { RateLimiter, fetchText } from "./http.js";

const SEARCH = "https://rest.uniprot.org/uniprotkb/search";
const FIELDS = "accession,gene_primary,gene_synonym,gene_oln,organism_id";
const BATCH = 100;

export interface UniProtEntry {
  accession: string;
  reviewed: boolean;
  taxonId: number | null;
  geneNames: string[]; // 主な遺伝子名
  geneSynonyms: string[];
  orderedLocusNames: string[];
}

export interface UniProtResult {
  release: string;
  entries: Map<string, UniProtEntry>;
}

interface CacheFile {
  release: string;
  entries: UniProtEntry[];
}

export async function fetchUniProt(
  accessions: string[],
  opts: { cacheDir: string; offline: boolean; cacheKey: string },
): Promise<UniProtResult> {
  const file = join(opts.cacheDir, "uniprot", `${opts.cacheKey}.json`);
  const wanted = [...new Set(accessions)].sort();

  if (opts.offline) {
    const cache = JSON.parse(
      await readFile(file, "utf8").catch(() => {
        throw new Error(`UniProt のキャッシュがありません: ${file}`);
      }),
    ) as CacheFile;
    return { release: cache.release, entries: new Map(cache.entries.map((e) => [e.accession, e])) };
  }

  const limiter = new RateLimiter(200);
  const entries: UniProtEntry[] = [];
  const releases = new Set<string>();
  for (let i = 0; i < wanted.length; i += BATCH) {
    const batch = wanted.slice(i, i + BATCH);
    const query = batch.map((a) => `accession:${a}`).join(" OR ");
    const url = `${SEARCH}?${new URLSearchParams({ query, fields: FIELDS, format: "json", size: "500" })}`;
    await limiter.wait();
    const res = await fetchText(url);
    const release = res.headers.get("x-uniprot-release");
    if (release) releases.add(release);
    entries.push(...parseSearch(res.body));
    process.stderr.write(`UniProt: ${Math.min(i + BATCH, wanted.length)} / ${wanted.length}\r`);
  }
  process.stderr.write("\n");
  if (releases.size > 1) {
    throw new Error(`取得の途中で UniProt の版が変わりました: ${[...releases].join(", ")}。もう一度実行してください`);
  }
  entries.sort((a, b) => (a.accession < b.accession ? -1 : a.accession > b.accession ? 1 : 0));
  const release = [...releases][0] ?? "unknown";
  await mkdir(join(opts.cacheDir, "uniprot"), { recursive: true });
  await writeFile(file, JSON.stringify({ release, entries } satisfies CacheFile) + "\n");
  return { release, entries: new Map(entries.map((e) => [e.accession, e])) };
}

interface RawEntry {
  primaryAccession: string;
  entryType?: string;
  organism?: { taxonId?: number };
  genes?: {
    geneName?: { value: string };
    synonyms?: { value: string }[];
    orderedLocusNames?: { value: string }[];
  }[];
}

export function parseSearch(json: string): UniProtEntry[] {
  const data = JSON.parse(json) as { results?: RawEntry[] };
  return (data.results ?? []).map((r) => ({
    accession: r.primaryAccession,
    reviewed: (r.entryType ?? "").includes("Swiss-Prot"),
    taxonId: r.organism?.taxonId ?? null,
    geneNames: (r.genes ?? []).flatMap((g) => (g.geneName ? [g.geneName.value] : [])),
    geneSynonyms: (r.genes ?? []).flatMap((g) => (g.synonyms ?? []).map((s) => s.value)),
    orderedLocusNames: (r.genes ?? []).flatMap((g) => (g.orderedLocusNames ?? []).map((s) => s.value)),
  }));
}

/** 次のページの URL(Link ヘッダーの rel="next") */
export function nextLink(link: string | null): string | null {
  if (!link) return null;
  const m = /<([^>]+)>\s*;\s*rel="next"/.exec(link);
  return m?.[1] ?? null;
}

/**
 * 道 B(DESIGN.md 7.10): その生物(UniProt の分類番号)の項目を、ページを送って全部取る。
 * .cache/uniprot/<cacheKey>.json に保存し、--offline ではそれを読む。
 */
export async function fetchUniProtByOrganism(
  organismId: number,
  opts: { cacheDir: string; offline: boolean; cacheKey: string },
): Promise<UniProtResult> {
  const file = join(opts.cacheDir, "uniprot", `${opts.cacheKey}.json`);
  if (opts.offline) {
    const cache = JSON.parse(
      await readFile(file, "utf8").catch(() => {
        throw new Error(`UniProt のキャッシュがありません: ${file}`);
      }),
    ) as CacheFile;
    return { release: cache.release, entries: new Map(cache.entries.map((e) => [e.accession, e])) };
  }
  const limiter = new RateLimiter(200);
  const entries: UniProtEntry[] = [];
  const releases = new Set<string>();
  let url: string | null =
    `${SEARCH}?${new URLSearchParams({ query: `organism_id:${organismId}`, fields: FIELDS, format: "json", size: "500" })}`;
  while (url) {
    await limiter.wait();
    const res = await fetchText(url);
    const release = res.headers.get("x-uniprot-release");
    if (release) releases.add(release);
    entries.push(...parseSearch(res.body));
    const total = res.headers.get("x-total-results");
    process.stderr.write(`UniProt(生物 ${organismId}): ${entries.length} / ${total ?? "?"}\r`);
    url = nextLink(res.headers.get("link"));
  }
  process.stderr.write("\n");
  if (releases.size > 1) {
    throw new Error(`取得の途中で UniProt の版が変わりました: ${[...releases].join(", ")}。もう一度実行してください`);
  }
  entries.sort((a, b) => (a.accession < b.accession ? -1 : a.accession > b.accession ? 1 : 0));
  const release = [...releases][0] ?? "unknown";
  await mkdir(join(opts.cacheDir, "uniprot"), { recursive: true });
  await writeFile(file, JSON.stringify({ release, entries } satisfies CacheFile) + "\n");
  return { release, entries: new Map(entries.map((e) => [e.accession, e])) };
}
