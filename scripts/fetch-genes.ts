// 遺伝子データの取得スクリプト(DESIGN.md 7章)。
// 使い方:
//   npm run fetch-genes -- <accession> [--curated data/genes_initial.json] [--offline]
//   npm run fetch-genes -- --strain <株の id> [--curated <初期データ>] [--offline](株の DNA 分子をまとめて。DESIGN.md 7.10)

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import {
  applyToCurated,
  applyToCuratedByReplicon,
  formatCurated,
  type CuratedDoc,
  type CuratedResult,
  type CuratedSource,
} from "./lib/curated.js";
import { extractGenes, parseGenBank, type LocusTagSource } from "./lib/genbank.js";
import { fetchNcbi, fetchTaxonLineage, type NcbiOptions } from "./lib/ncbi.js";
import { formatNeighbors } from "./lib/neighbors.js";
import { buildReport, buildStrainReport, type ReportInput } from "./lib/report.js";
import { fetchUniProt, fetchUniProtByOrganism } from "./lib/uniprot.js";
import { verifyGene, xrefsByOrderedLocus, type GeneratedGene, type VerifiedGene } from "./lib/verify.js";

const CACHE_DIR = ".cache";
import { locusTagRegExp } from "./lib/strains.js";

const OUT_DIR = join("data", "generated");
/** 周辺の遺伝子の軽いファイル(配信する。DESIGN.md 7.5) */
const NEIGHBORS_DIR = join("public", "neighbors");
const STRAINS_PATH = join("data", "strains.json");

/** 取り方(株のデータから決まる。DESIGN.md 2.2・7.10) */
interface FetchPlan {
  locusTagSource: LocusTagSource;
  /** old_locus_tag のうち主な番号にするものの形(株の locusTagPattern) */
  locusTagPattern?: RegExp;
  /** 道 B の UniProt の生物。null なら道 A(NCBI の CDS の番号) */
  uniprotOrganismId: number | null;
  /** NCBI に名前がないとき UniProt の名前を使う(SPEC.md Q-30) */
  uniprotSymbolFallback?: boolean;
}

interface AccessionResult {
  accession: string;
  generated: GeneratedGene[];
  failedTags: Set<string>;
  positionSource: string;
  report: ReportInput;
  verified: VerifiedGene[];
}

async function processAccession(
  accessionArg: string,
  plan: FetchPlan,
  ncbiOpts: NcbiOptions,
): Promise<AccessionResult> {
  const offline = ncbiOpts.offline;
  // 1. 取得
  const ncbi = await fetchNcbi(accessionArg, ncbiOpts, (gb) => parseGenBank(gb).taxonId);
  const record = parseGenBank(ncbi.genbank);
  if (record.accession !== ncbi.summary.accession) {
    throw new Error(`GenBank の番号(${record.accession})が要約(${ncbi.summary.accession})と違います`);
  }
  if (record.length !== ncbi.summary.length) {
    throw new Error(`GenBank の長さ(${record.length})が要約(${ncbi.summary.length})と違います`);
  }

  // 2〜3. 読み取りと位置の変換
  const { genes, warnings } = extractGenes(record, {
    locusTagSource: plan.locusTagSource,
    ...(plan.locusTagPattern ? { locusTagPattern: plan.locusTagPattern } : {}),
  });
  console.error(`${record.accession}: gene ${genes.length} 件`);

  // 4〜5. UniProt との照合
  const lineage = new Set(ncbi.lineage);
  let verified: VerifiedGene[];
  let uniprotRelease: string;
  if (plan.uniprotOrganismId === null) {
    // 道 A: NCBI の CDS に載った UniProt の番号
    const xrefs = genes.flatMap((g) => g.uniprotXrefs);
    const uniprot = await fetchUniProt(xrefs, { cacheDir: CACHE_DIR, offline, cacheKey: record.accession });
    uniprotRelease = uniprot.release;
    verified = genes.map((g) =>
      verifyGene(g, uniprot.entries, lineage, { uniprotSymbolFallback: plan.uniprotSymbolFallback ?? false }),
    );
  } else {
    // 道 B: UniProt の、その生物の項目を遺伝子の番号で引く(DESIGN.md 7.10)
    const organism = plan.uniprotOrganismId;
    const uniprot = await fetchUniProtByOrganism(organism, {
      cacheDir: CACHE_DIR,
      offline,
      cacheKey: `organism-${organism}`,
    });
    uniprotRelease = uniprot.release;
    const { xrefs, ambiguous } = xrefsByOrderedLocus(uniprot.entries.values());
    // UniProt の生物が NCBI の生物かその祖先、または NCBI の生物の子孫(亜株)なら合格
    const ncbiTaxon = record.taxonId;
    const descendant = new Map<number, boolean>();
    for (const t of new Set([...uniprot.entries.values()].map((e) => e.taxonId))) {
      if (t === null || lineage.has(t)) continue;
      const up = await fetchTaxonLineage(t, ncbiOpts);
      descendant.set(t, ncbiTaxon !== null && up.includes(ncbiTaxon));
    }
    const taxonOk = (t: number) => lineage.has(t) || descendant.get(t) === true;
    verified = genes.map((g) =>
      verifyGene({ ...g, uniprotXrefs: xrefs.get(g.locusTag) ?? [] }, uniprot.entries, taxonOk, {
        source: "uniprot-oln",
        ambiguous: ambiguous.has(g.locusTag),
        uniprotSymbolFallback: plan.uniprotSymbolFallback ?? false,
      }),
    );
  }
  const failedTags = new Set(verified.filter((v) => v.status === "failed").map((v) => v.gene.locusTag));

  // 6. 書き出し
  await mkdir(OUT_DIR, { recursive: true });
  const generated = {
    meta: {
      accession: record.accession,
      title: ncbi.summary.title,
      length: record.length,
      circular: record.circular,
      kind: ncbi.summary.kind,
      ncbiUpdateDate: ncbi.summary.updateDate,
      retrievedAt: ncbi.retrievedAt,
      sourceSha256: ncbi.sha256,
      uniprotRelease,
      script: "scripts/fetch-genes.ts",
    },
    genes: verified.map((v) => v.gene),
  };
  const genesPath = join(OUT_DIR, `${record.accession}.genes.json`);
  // 1遺伝子1行にして、差分を読みやすくする
  const body = generated.genes.map((g) => "    " + JSON.stringify(g)).join(",\n");
  await writeFile(
    genesPath,
    `{\n  "meta": ${JSON.stringify(generated.meta, null, 2).replace(/\n/g, "\n  ")},\n  "genes": [\n${body}\n  ]\n}\n`,
  );

  const positionSource = `${record.accession} / ${ncbi.retrievedAt.slice(0, 10)}`;
  // 周辺の遺伝子の軽いファイル(Q-13)。遺伝子の番号・名前・位置・鎖だけ
  await mkdir(NEIGHBORS_DIR, { recursive: true });
  await writeFile(
    join(NEIGHBORS_DIR, `${record.accession}.json`),
    formatNeighbors({ accession: record.accession, length: record.length, source: positionSource }, generated.genes),
  );

  const counts = {
    verified: verified.filter((v) => v.status === "verified").length,
    noUniprot: verified.filter((v) => v.status === "no-uniprot").length,
    failed: failedTags.size,
  };
  console.error(
    `${record.accession}: 照合済み ${counts.verified}、UniProt の対応なし ${counts.noUniprot}、照合失敗 ${counts.failed}(全遺伝子。失敗にはしない)`,
  );

  return {
    accession: record.accession,
    generated: generated.genes,
    failedTags,
    positionSource,
    verified,
    report: {
      summary: ncbi.summary,
      retrievedAt: ncbi.retrievedAt,
      sha256: ncbi.sha256,
      uniprotRelease,
      verified,
      parseWarnings: warnings,
      curated: null,
    },
  };
}

interface StrainJson {
  id: string;
  displayName: string;
  locusTagLabel?: string | null;
  locusTagSource?: LocusTagSource | null;
  locusTagPattern?: string | null;
  uniprotOrganismId?: number | null;
  uniprotSymbolFallback?: boolean;
  replicons: { id: string; present: boolean; refSeqAccession: string | null }[];
}

async function main(): Promise<number> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      curated: { type: "string" },
      strain: { type: "string" },
      offline: { type: "boolean", default: false },
    },
  });
  const usage =
    "使い方: npm run fetch-genes -- <accession> [--curated <path>] [--offline]\n" +
    "        npm run fetch-genes -- --strain <株の id> [--curated <path>] [--offline]";
  if (values.strain ? positionals.length > 0 : positionals.length !== 1) {
    console.error(usage);
    return 2;
  }
  const ncbiOpts: NcbiOptions = {
    cacheDir: CACHE_DIR,
    offline: values.offline ?? false,
    apiKey: process.env.NCBI_API_KEY || undefined,
  };
  const curatedDoc = values.curated ? (JSON.parse(await readFile(values.curated, "utf8")) as CuratedDoc) : null;

  let curated: { path: string; result: CuratedResult } | null = null;
  const written: string[] = [];

  if (!values.strain) {
    // DNA 分子1本(今までの使い方。MG1655)
    const r = await processAccession(
      positionals[0]!,
      { locusTagSource: "locus_tag", uniprotOrganismId: null },
      ncbiOpts,
    );
    if (curatedDoc && values.curated) {
      const result = applyToCurated(curatedDoc, r.generated, r.failedTags, r.positionSource);
      await writeFile(values.curated, formatCurated(result.doc));
      curated = { path: values.curated, result };
    }
    const reportPath = join(OUT_DIR, `${r.accession}.report.md`);
    await writeFile(reportPath, buildReport({ ...r.report, curated }));
    written.push(join(OUT_DIR, `${r.accession}.genes.json`), reportPath);
  } else {
    // 株の DNA 分子をまとめて(DESIGN.md 7.10)
    const strains = (JSON.parse(await readFile(STRAINS_PATH, "utf8")) as { strains: StrainJson[] }).strains;
    const strain = strains.find((s) => s.id === values.strain);
    if (!strain) throw new Error(`株が見つかりません: ${values.strain}(${STRAINS_PATH})`);
    const plan: FetchPlan = {
      locusTagSource: strain.locusTagSource ?? "locus_tag",
      uniprotOrganismId: strain.uniprotOrganismId ?? null,
      uniprotSymbolFallback: strain.uniprotSymbolFallback ?? false,
    };
    const pattern = locusTagRegExp({ ...strain, locusTagSource: plan.locusTagSource });
    if (pattern) plan.locusTagPattern = pattern;
    const replicons = strain.replicons.filter((r) => r.present && r.refSeqAccession);
    if (replicons.length === 0) throw new Error(`取得する DNA 分子がありません: ${strain.id}`);
    const sources = new Map<string, CuratedSource>();
    const parts: ReportInput[] = [];
    for (const rep of replicons) {
      const r = await processAccession(rep.refSeqAccession!, plan, ncbiOpts);
      if (r.accession !== rep.refSeqAccession) {
        throw new Error(`取得した番号(${r.accession})が株のデータ(${rep.refSeqAccession})と違います`);
      }
      sources.set(rep.id, { generated: r.generated, failedTags: r.failedTags, positionSource: r.positionSource });
      parts.push(r.report);
      written.push(join(OUT_DIR, `${r.accession}.genes.json`));
    }
    if (curatedDoc && values.curated) {
      const result = applyToCuratedByReplicon(curatedDoc, sources);
      await writeFile(values.curated, formatCurated(result.doc));
      curated = { path: values.curated, result };
    }
    const reportPath = join(OUT_DIR, `${strain.id}.report.md`);
    await writeFile(
      reportPath,
      buildStrainReport(`${strain.displayName}(${strain.id})`, parts, curated, strain.locusTagLabel ?? "b番号"),
    );
    written.push(reportPath);
  }

  console.error(`書き出し: ${[...written, ...(curated ? [curated.path] : [])].join("、")}`);
  if (curated && curated.result.failures.length > 0) {
    console.error(`人が書いたデータで失敗が ${curated.result.failures.length} 件あります:`);
    for (const f of curated.result.failures) console.error(`  - ${f}`);
    return 1;
  }
  return 0;
}

main().then(
  (code) => process.exit(code),
  (e: unknown) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  },
);
