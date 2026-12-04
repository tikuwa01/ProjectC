// 遺伝子データの取得スクリプト(DESIGN.md 7章)。
// 使い方: npm run fetch-genes -- <accession> [--curated data/genes_initial.json] [--offline]

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { applyToCurated, formatCurated, type CuratedDoc } from "./lib/curated.js";
import { extractGenes, parseGenBank } from "./lib/genbank.js";
import { fetchNcbi } from "./lib/ncbi.js";
import { formatNeighbors } from "./lib/neighbors.js";
import { buildReport } from "./lib/report.js";
import { fetchUniProt } from "./lib/uniprot.js";
import { verifyGene } from "./lib/verify.js";

const CACHE_DIR = ".cache";
const OUT_DIR = join("data", "generated");
/** 周辺の遺伝子の軽いファイル(配信する。DESIGN.md 7.5) */
const NEIGHBORS_DIR = join("public", "neighbors");

async function main(): Promise<number> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      curated: { type: "string" },
      offline: { type: "boolean", default: false },
    },
  });
  const accessionArg = positionals[0];
  if (!accessionArg || positionals.length > 1) {
    console.error("使い方: npm run fetch-genes -- <accession> [--curated <path>] [--offline]");
    return 2;
  }
  const offline = values.offline ?? false;
  const apiKey = process.env.NCBI_API_KEY || undefined;

  // 1. 取得
  const ncbi = await fetchNcbi(accessionArg, { cacheDir: CACHE_DIR, offline, apiKey }, (gb) => {
    return parseGenBank(gb).taxonId;
  });
  const record = parseGenBank(ncbi.genbank);
  if (record.accession !== ncbi.summary.accession) {
    throw new Error(`GenBank の番号(${record.accession})が要約(${ncbi.summary.accession})と違います`);
  }
  if (record.length !== ncbi.summary.length) {
    throw new Error(`GenBank の長さ(${record.length})が要約(${ncbi.summary.length})と違います`);
  }

  // 2〜3. 読み取りと位置の変換
  const { genes, warnings } = extractGenes(record);
  console.error(`${record.accession}: gene ${genes.length} 件`);

  // 4〜5. UniProt との照合
  const xrefs = genes.flatMap((g) => g.uniprotXrefs);
  const uniprot = await fetchUniProt(xrefs, { cacheDir: CACHE_DIR, offline, cacheKey: record.accession });
  const lineage = new Set(ncbi.lineage);
  const verified = genes.map((g) => verifyGene(g, uniprot.entries, lineage));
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
      uniprotRelease: uniprot.release,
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

  // 周辺の遺伝子の軽いファイル(Q-13)。b番号・名前・位置・鎖だけ
  await mkdir(NEIGHBORS_DIR, { recursive: true });
  await writeFile(
    join(NEIGHBORS_DIR, `${record.accession}.json`),
    formatNeighbors(
      {
        accession: record.accession,
        length: record.length,
        source: `${record.accession} / ${ncbi.retrievedAt.slice(0, 10)}`,
      },
      generated.genes,
    ),
  );

  let curated: { path: string; result: ReturnType<typeof applyToCurated> } | null = null;
  if (values.curated) {
    const doc = JSON.parse(await readFile(values.curated, "utf8")) as CuratedDoc;
    const source = `${record.accession} / ${ncbi.retrievedAt.slice(0, 10)}`;
    const result = applyToCurated(doc, generated.genes, failedTags, source);
    await writeFile(values.curated, formatCurated(result.doc));
    curated = { path: values.curated, result };
  }

  const reportPath = join(OUT_DIR, `${record.accession}.report.md`);
  await writeFile(
    reportPath,
    buildReport({
      summary: ncbi.summary,
      retrievedAt: ncbi.retrievedAt,
      sha256: ncbi.sha256,
      uniprotRelease: uniprot.release,
      verified,
      parseWarnings: warnings,
      curated,
    }),
  );

  const counts = {
    verified: verified.filter((v) => v.status === "verified").length,
    noUniprot: verified.filter((v) => v.status === "no-uniprot").length,
    failed: failedTags.size,
  };
  console.error(
    `照合済み ${counts.verified}、UniProt の対応なし ${counts.noUniprot}、照合失敗 ${counts.failed}(全遺伝子。失敗にはしない)`,
  );
  console.error(`書き出し: ${genesPath}、${reportPath}${curated ? `、${curated.path}` : ""}`);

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
