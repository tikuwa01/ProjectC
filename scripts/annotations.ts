// 全遺伝子の詳細の取り込み(SPEC.md 7章、DESIGN.md 5.2、タスク5.5)。
// 使い方: npm run annotations -- <手順> --batch <バッチ> [--offline]
//   select    試行の遺伝子を選ぶ → data/annotations/<バッチ>/sample.json
//   fetch     UniProt から詳細を取る → .cache/uniprot/<バッチ>.json(--offline なら取らない)
//   keywords  取った項目のキーワード・GO の数(対応表の下書き用)→ 標準出力
//   build     組み立てる → data/annotations/<バッチ>/annotations.json と report.md
//   check     .cache から作り直して annotations.json と同じか、要約・タグの決まりを守るかを確かめる
//   sql       Supabase の SQL Editor で流す SQL → .cache/annotations/<バッチ>.sql
// 取り方の決まりは docs/DATA_SOURCES.md 4章(順番に、間をあけて、429 は待ってやり直す)。

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { RateLimiter, fetchText } from "./lib/http.js";
import {
  DETAIL_FIELDS,
  buildGeneAnnotation,
  checkSummary,
  parseDetailSearch,
  selectStratified,
  sharedLoci,
  countQuery,
  toSqlParts,
  validateRoleTagMap,
  type Candidate,
  type DetailEntry,
  type GeneAnnotation,
  type RoleTagMap,
  type Selected,
  type Stratum,
  type SummaryEntry,
} from "./lib/annotations.js";
import type { GeneratedGene } from "./lib/verify.js";

const SEARCH = "https://rest.uniprot.org/uniprotkb/search";
/** UniProt への問い合わせの間隔(控えめに。DATA_SOURCES.md 4章) */
const UNIPROT_INTERVAL_MS = 1000;
const UNIPROT_BATCH = 100;
const ROLE_TAG_MAP = join("data", "role-tag-map.json");
const INITIAL_FILES = [join("data", "genes_initial.json"), join("data", "genes_initial.synechocystis-pcc6803.json")];
/** 照合に失敗した遺伝子(UniProt の項目を入れない。対象から外す) */
const EXCLUDED_FAILED = ["ecoli-k12-mg1655/b0282", "ecoli-k12-mg1655/b4583"];

interface StrainsDoc {
  strains: {
    id: string;
    available: boolean;
    replicons: { id: string; kind: string; present: boolean; refSeqAccession: string | null }[];
  }[];
}
interface GeneratedDoc {
  meta: { accession: string; ncbiUpdateDate: string; retrievedAt: string; uniprotRelease: string };
  genes: GeneratedGene[];
}
interface SampleDoc {
  batch: string;
  seed: number;
  note: string;
  strata: Stratum[];
  excluded: string[];
  genes: Selected[];
}
interface CacheDoc {
  batch: string;
  release: string;
  releaseDate: string | null;
  retrievedAt: string;
  /** 応答の本文(そのまま) */
  responses: string[];
}
interface SummariesDoc {
  note: string;
  summaries: Record<string, string>;
}
interface SpotCheckDoc {
  note: string;
  results: { key: string; verdict: "ok" | "overstated" | "wrong"; note: string; fixed?: boolean }[];
}
interface AnnotationsDoc {
  meta: {
    batch: string;
    uniprotRelease: string;
    uniprotReleaseDate: string | null;
    uniprotRetrievedAt: string;
    roleTagMap: string | null;
    script: string;
  };
  genes: GeneAnnotation[];
}

const readJson = async <T>(path: string): Promise<T> => JSON.parse(await readFile(path, "utf8")) as T;
const readJsonOr = async <T>(path: string, fallback: T): Promise<T> =>
  readFile(path, "utf8").then(
    (s) => JSON.parse(s) as T,
    () => fallback,
  );
const key = (g: { strainId: string; locusTag: string }) => `${g.strainId}/${g.locusTag}`;
const json = (v: unknown) => JSON.stringify(v, null, 2) + "\n";

const batchDir = (batch: string) => join("data", "annotations", batch);
const cachePath = (batch: string) => join(".cache", "uniprot", `${batch}.json`);

/** 2株の全遺伝子(株・DNA 分子つき)と、NCBI の取得の記録 */
async function loadGenes() {
  const strains = await readJson<StrainsDoc>(join("data", "strains.json"));
  const genes: (GeneratedGene & { strainId: string; repliconId: string; accession: string; plasmid: boolean })[] = [];
  const ncbi = new Map<string, GeneratedDoc["meta"]>();
  for (const s of strains.strains.filter((x) => x.available)) {
    for (const r of s.replicons.filter((x) => x.present && x.refSeqAccession)) {
      const doc = await readJson<GeneratedDoc>(join("data", "generated", `${r.refSeqAccession}.genes.json`));
      ncbi.set(doc.meta.accession, doc.meta);
      for (const g of doc.genes) {
        genes.push({
          ...g,
          strainId: s.id,
          repliconId: r.id,
          accession: doc.meta.accession,
          plasmid: r.kind === "plasmid",
        });
      }
    }
  }
  return { genes, ncbi };
}

async function initialKeys(): Promise<Set<string>> {
  const out = new Set<string>();
  const strains = await readJson<StrainsDoc>(join("data", "strains.json"));
  for (const f of INITIAL_FILES) {
    const doc = await readJson<{ strainId?: string; genes: { locusTag: string }[] }>(f);
    const strainId = doc.strainId ?? (f.includes("synechocystis") ? "synechocystis-pcc6803" : "ecoli-k12-mg1655");
    if (!strains.strains.some((s) => s.id === strainId)) throw new Error(`株が見つかりません: ${strainId}`);
    for (const g of doc.genes) out.add(`${strainId}/${g.locusTag}`);
  }
  return out;
}

/** 試行 5.5a の層(計画 2.1)。合計100件 */
const PILOT_STRATA: Stratum[] = [
  { name: "MG1655 Swiss-Prot", strainId: "ecoli-k12-mg1655", plasmid: false, status: "swissprot", count: 45 },
  { name: "MG1655 UniProt なし", strainId: "ecoli-k12-mg1655", plasmid: false, status: "none", count: 5 },
  { name: "PCC 6803 Swiss-Prot", strainId: "synechocystis-pcc6803", plasmid: false, status: "swissprot", count: 15 },
  { name: "PCC 6803 TrEMBL", strainId: "synechocystis-pcc6803", plasmid: false, status: "trembl", count: 25 },
  { name: "PCC 6803 UniProt なし", strainId: "synechocystis-pcc6803", plasmid: false, status: "none", count: 5 },
  { name: "PCC 6803 プラスミド", strainId: "synechocystis-pcc6803", plasmid: true, status: null, count: 5 },
];
const PILOT_SEED = 20261206;

async function cmdSelect(batch: string) {
  // Swiss-Prot か TrEMBL かは、fetch-genes の UniProt のキャッシュで分かる
  const reviewed = new Map<string, boolean>();
  for (const f of ["NC_000913.3.json", "organism-1111708.json"]) {
    const doc = await readJson<{ entries: { accession: string; reviewed: boolean }[] }>(
      join(".cache", "uniprot", f),
    ).catch(() => {
      throw new Error(
        `UniProt のキャッシュがありません: .cache/uniprot/${f}。先に npm run fetch-genes を流してください`,
      );
    });
    for (const e of doc.entries) reviewed.set(e.accession, e.reviewed);
  }
  const { genes } = await loadGenes();
  const initial = await initialKeys();
  const excluded = new Set([...initial, ...EXCLUDED_FAILED]);
  const candidates: Candidate[] = [];
  for (const g of genes) {
    if (excluded.has(key(g))) continue;
    let status: Candidate["status"];
    if (g.uniprotId && g.uniprotCheck === "verified") {
      const r = reviewed.get(g.uniprotId);
      if (r === undefined) continue; // キャッシュにない(数えない)
      status = r ? "swissprot" : "trembl";
    } else if (!g.uniprotId) {
      status = "none";
    } else {
      continue; // 照合できていない UniProt(使わない)
    }
    candidates.push({
      strainId: g.strainId,
      repliconId: g.repliconId,
      accession: g.accession,
      locusTag: g.locusTag,
      symbol: g.symbol,
      uniprotId: status === "none" ? null : g.uniprotId,
      status,
      plasmid: g.plasmid,
    });
  }
  const selected = selectStratified(candidates, PILOT_STRATA, PILOT_SEED);
  const doc: SampleDoc = {
    batch,
    seed: PILOT_SEED,
    note: "タスク5.5a の試行の遺伝子。scripts/annotations.ts select が、層ごとに種で無作為に選んだ。初期データと照合に失敗した遺伝子は外した。手で直さない",
    strata: PILOT_STRATA,
    excluded: [...excluded].sort(),
    genes: selected,
  };
  await mkdir(batchDir(batch), { recursive: true });
  await writeFile(join(batchDir(batch), "sample.json"), json(doc));
  console.log(`選んだ: ${selected.length} 件(候補 ${candidates.length})`);
}

async function cmdFetch(batch: string, offline: boolean) {
  if (offline) {
    await readJson<CacheDoc>(cachePath(batch));
    console.log("--offline: 取らない(キャッシュあり)");
    return;
  }
  const sample = await readJson<SampleDoc>(join(batchDir(batch), "sample.json"));
  const ids = [...new Set(sample.genes.flatMap((g) => (g.uniprotId ? [g.uniprotId] : [])))].sort();
  const limiter = new RateLimiter(UNIPROT_INTERVAL_MS);
  const responses: string[] = [];
  const releases = new Set<string>();
  let releaseDate: string | null = null;
  const retrievedAt = new Date().toISOString().replace(/\.\d+Z$/, "Z");
  for (let i = 0; i < ids.length; i += UNIPROT_BATCH) {
    const part = ids.slice(i, i + UNIPROT_BATCH);
    const query = part.map((a) => `accession:${a}`).join(" OR ");
    let url: string | null =
      `${SEARCH}?${new URLSearchParams({ query, fields: DETAIL_FIELDS, format: "json", size: "500" })}`;
    // ページ送り(念のため。100件の問い合わせは1ページに収まる)
    while (url) {
      await limiter.wait();
      const res = await fetchText(url);
      const rel = res.headers.get("x-uniprot-release");
      if (rel) releases.add(rel);
      releaseDate ??= res.headers.get("x-uniprot-release-date");
      responses.push(res.body);
      const next = /<([^>]+)>\s*;\s*rel="next"/.exec(res.headers.get("link") ?? "");
      url = next?.[1] ?? null;
    }
    process.stderr.write(`UniProt: ${Math.min(i + UNIPROT_BATCH, ids.length)} / ${ids.length}\n`);
  }
  if (releases.size !== 1) throw new Error(`UniProt の版が1つに決まりません: ${[...releases].join(", ") || "なし"}`);
  const got = new Set(responses.flatMap((b) => parseDetailSearch(b).map((e) => e.accession)));
  const missing = ids.filter((a) => !got.has(a));
  if (missing.length > 0) throw new Error(`UniProt から返ってこなかった番号: ${missing.join(", ")}`);
  const doc: CacheDoc = { batch, release: [...releases][0] as string, releaseDate, retrievedAt, responses };
  await mkdir(join(".cache", "uniprot"), { recursive: true });
  await writeFile(cachePath(batch), JSON.stringify(doc) + "\n");
  console.log(`取った: ${got.size} 件(リリース ${doc.release}、${responses.length} 回の問い合わせ)`);
}

async function loadEntries(batch: string) {
  const cache = await readJson<CacheDoc>(cachePath(batch)).catch(() => {
    throw new Error(`UniProt のキャッシュがありません: ${cachePath(batch)}。先に fetch を流してください`);
  });
  const entries = new Map<string, DetailEntry>();
  for (const b of cache.responses) for (const e of parseDetailSearch(b)) entries.set(e.accession, e);
  return { cache, entries };
}

async function cmdKeywords(batch: string) {
  const { entries } = await loadEntries(batch);
  const kw = new Map<string, { name: string; category: string | null; n: number }>();
  const go = new Map<string, { term: string | null; n: number }>();
  for (const e of entries.values()) {
    for (const k of e.keywords) {
      const x = kw.get(k.id) ?? { name: k.name, category: k.category, n: 0 };
      x.n++;
      kw.set(k.id, x);
    }
    for (const g of e.go) {
      const x = go.get(g.id) ?? { term: g.term, n: 0 };
      x.n++;
      go.set(g.id, x);
    }
  }
  const out = {
    entries: entries.size,
    withFunction: [...entries.values()].filter((e) => e.functionText).length,
    keywords: [...kw].sort((a, b) => b[1].n - a[1].n).map(([id, v]) => ({ id, ...v })),
    go: [...go].sort((a, b) => b[1].n - a[1].n).map(([id, v]) => ({ id, ...v })),
  };
  console.log(json(out));
}

/** .cache と data/ から組み立てる(build と check で同じものを使う) */
async function assemble(batch: string): Promise<{ doc: AnnotationsDoc; problems: string[]; stats: string[] }> {
  const sample = await readJson<SampleDoc>(join(batchDir(batch), "sample.json"));
  const { cache, entries } = await loadEntries(batch);
  const { genes, ncbi } = await loadGenes();
  const byKey = new Map(genes.map((g) => [key(g), g]));
  const tagsByStrain = new Map<string, Set<string>>();
  for (const g of genes) {
    const set = tagsByStrain.get(g.strainId) ?? new Set<string>();
    set.add(g.locusTag);
    tagsByStrain.set(g.strainId, set);
  }
  const map = await readJsonOr<RoleTagMap | null>(ROLE_TAG_MAP, null);
  const problems: string[] = [];
  if (map) problems.push(...validateRoleTagMap(map).map((e) => `対応表: ${e}`));
  const roleTags = map?.approved ? map : null;
  const summaries = await readJsonOr<SummariesDoc>(join(batchDir(batch), "summaries_ja.json"), {
    note: "",
    summaries: {},
  });
  const spot = await readJsonOr<SpotCheckDoc>(join(batchDir(batch), "spot-check.json"), { note: "", results: [] });
  const verdicts = new Map(spot.results.map((r) => [r.key, r.fixed ? "fixed" : r.verdict]));

  const out: GeneAnnotation[] = [];
  let flagged = 0;
  for (const s of sample.genes) {
    const g = byKey.get(key(s));
    if (!g) throw new Error(`遺伝子が見つかりません: ${key(s)}`);
    const meta = ncbi.get(g.accession);
    if (!meta) throw new Error(`NCBI の記録がありません: ${g.accession}`);
    const entry = s.uniprotId ? (entries.get(s.uniprotId) ?? null) : null;
    if (s.uniprotId && !entry) throw new Error(`UniProt の項目がありません: ${s.uniprotId}(${key(s)})`);
    let summary: SummaryEntry | null = null;
    const text = summaries.summaries[key(s)];
    if (text !== undefined) {
      const issues = checkSummary(text, entry?.functionText ?? null);
      const verdict = verdicts.get(key(s));
      let check: SummaryEntry["check"] = "unchecked";
      if (issues.length > 0) {
        problems.push(...issues.map((i) => `${key(s)} 要約: ${i}`));
        check = "flagged";
      } else if (verdict === "ok") check = "spot_checked";
      else if (verdict && verdict !== "fixed") check = "flagged";
      if (check === "flagged") flagged++;
      summary = { text, check };
    } else if (entry?.functionText) {
      problems.push(`${key(s)} 要約: 原文があるのに要約がない`);
    }
    const shared = entry
      ? sharedLoci(
          entry,
          [g.locusTag, ...(g.refSeqLocusTag ? [g.refSeqLocusTag] : [])],
          tagsByStrain.get(g.strainId) ?? new Set(),
        )
      : [];
    const ann = buildGeneAnnotation({ ...s, product: g.product, sharedLoci: shared }, entry, summary, {
      uniprotRelease: cache.release,
      uniprotRetrievedAt: cache.retrievedAt,
      ncbi: { accession: meta.accession, updateDate: meta.ncbiUpdateDate, retrievedAt: meta.retrievedAt },
      roleTags,
    });
    if (roleTags) {
      const vocab = new Set([...roleTags.tags.map((t) => t.tag), roleTags.unknownTag]);
      const tags = ann.fields.find((f) => f.field === "role_tags")?.value as string[] | undefined;
      for (const t of tags ?? []) if (!vocab.has(t)) problems.push(`${key(s)} タグが語彙にない: ${t}`);
    }
    out.push(ann);
  }
  for (const k of Object.keys(summaries.summaries)) {
    if (!sample.genes.some((s) => key(s) === k)) problems.push(`要約の番号が試行にない: ${k}`);
  }
  const count = (f: string) => out.filter((a) => a.fields.some((x) => x.field === f)).length;
  const tagCounts = new Map<string, number>();
  for (const a of out)
    for (const t of (a.fields.find((f) => f.field === "role_tags")?.value as string[] | undefined) ?? [])
      tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1);
  const stats = [
    `遺伝子: ${out.length}(層: ${sample.strata.map((x) => `${x.name} ${x.count}`).join("、")})`,
    `項目のある遺伝子: UniProt ${count("uniprot_id")}、推奨名・登録名 ${count("protein_name_en")}、Function ${count("function_en")}、キーワード ${count("keywords")}、GO ${count("go_ids")}、EC ${count("ec")}、NCBI の産物名 ${count("product_ncbi")}、要約 ${count("summary_ja")}、タグ ${count("role_tags")}`,
    `要約の確認: flagged ${flagged}、抜き取り ${spot.results.length} 件(ok ${spot.results.filter((r) => r.verdict === "ok").length})`,
    roleTags
      ? `タグ(対応表 ${roleTags.version}): ` +
        [...tagCounts]
          .sort((a, b) => b[1] - a[1])
          .map(([t, n]) => `${t} ${n}`)
          .join("、")
      : "タグ: 対応表が未承認のため付けていない",
  ];
  const doc: AnnotationsDoc = {
    meta: {
      batch,
      uniprotRelease: cache.release,
      uniprotReleaseDate: cache.releaseDate,
      uniprotRetrievedAt: cache.retrievedAt,
      roleTagMap: roleTags ? roleTags.version : null,
      script: "scripts/annotations.ts",
    },
    genes: out,
  };
  return { doc, problems, stats };
}

async function cmdBuild(batch: string) {
  const { doc, problems, stats } = await assemble(batch);
  await writeFile(join(batchDir(batch), "annotations.json"), json(doc));
  const report = [
    `# 全遺伝子の詳細 バッチ ${batch} の報告(自動の確認)`,
    "",
    `> scripts/annotations.ts build が作った。UniProt ${doc.meta.uniprotRelease}(${doc.meta.uniprotReleaseDate ?? "日付不明"})、取得 ${doc.meta.uniprotRetrievedAt}。`,
    "",
    "## 件数",
    ...stats.map((s) => `- ${s}`),
    "",
    "## 問題",
    ...(problems.length > 0 ? problems.map((p) => `- ${p}`) : ["- なし"]),
    "",
  ].join("\n");
  await writeFile(join(batchDir(batch), "report.md"), report);
  console.log(stats.join("\n"));
  console.log(problems.length > 0 ? `問題 ${problems.length} 件(report.md)` : "問題なし");
}

async function cmdCheck(batch: string) {
  const { doc, problems } = await assemble(batch);
  const saved = await readFile(join(batchDir(batch), "annotations.json"), "utf8");
  if (saved !== json(doc))
    problems.push("annotations.json が .cache と data/ から作り直したものと違う(build を流し直す)");
  if (problems.length > 0) {
    console.error(problems.map((p) => `- ${p}`).join("\n"));
    process.exitCode = 1;
  } else {
    console.log(`確認: 問題なし(${doc.genes.length} 件)`);
  }
}

async function cmdSql(batch: string) {
  const doc = await readJson<AnnotationsDoc>(join(batchDir(batch), "annotations.json"));
  const parts = toSqlParts(batch, doc.genes);
  const dir = join(".cache", "annotations");
  await mkdir(dir, { recursive: true });
  for (const [i, sql] of parts.entries()) {
    const path = join(dir, `${batch}.${i + 1}-of-${parts.length}.sql`);
    await writeFile(path, sql);
    console.log(`${path}: ${Buffer.byteLength(sql)} バイト`);
  }
  const rows = doc.genes.reduce((n, g) => n + g.fields.length, 0);
  console.log(`遺伝子 ${doc.genes.length}、項目 ${rows}。確かめの問い合わせ:\n${countQuery(batch)}`);
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { batch: { type: "string" }, offline: { type: "boolean", default: false } },
  });
  const step = positionals[0];
  const batch = values.batch;
  if (!step || !batch || !/^[a-z0-9.-]+$/.test(batch)) {
    throw new Error(
      "使い方: npm run annotations -- <select|fetch|keywords|build|check|sql> --batch <バッチ> [--offline]",
    );
  }
  switch (step) {
    case "select":
      return cmdSelect(batch);
    case "fetch":
      return cmdFetch(batch, values.offline);
    case "keywords":
      return cmdKeywords(batch);
    case "build":
      return cmdBuild(batch);
    case "check":
      return cmdCheck(batch);
    case "sql":
      return cmdSql(batch);
    default:
      throw new Error(`知らない手順: ${step}`);
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
