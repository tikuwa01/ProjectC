// 全遺伝子の詳細の取り込み(SPEC.md 7章、DESIGN.md 5.2、タスク5.5)。
// 使い方: npm run annotations -- <手順> --batch <バッチ> [--offline]
//   select    試行の遺伝子を選ぶ → data/annotations/<バッチ>/sample.json
//   plan-full 5.5b: 残りの全遺伝子を200件ずつのバッチに分ける → data/annotations/full-5.5b.NN/sample.json(--batch 不要)
//   plan-basic --strain <株の id>: 新しい株の全遺伝子を basic(名前・UniProt・役割タグ。要約なし)の200件ずつのバッチに
//             → data/annotations/basic-<株の id>.NN/sample.json(DESIGN.md 7.12)
//   plan-initial 初期データの遺伝子を basic の1バッチに(UniProt の番号が初期データと全件一致を確かめる)
//             → data/annotations/basic-initial.01/sample.json(提案 C。DESIGN.md 7.12)
//   retag     コミット済みの annotations.json のキーワード・GO から、今の対応表で role_tags を作り直す(通信も .cache も不要)
//   fetch     UniProt から詳細を取る → .cache/uniprot/<バッチ>.json(--offline なら取らない)
//   keywords  取った項目のキーワード・GO の数(対応表の下書き用)→ 標準出力
//   build     組み立てる → data/annotations/<バッチ>/annotations.json と report.md
//   check     .cache から作り直して annotations.json と同じか、要約・タグの決まりを守るかを確かめる
//   sql       Supabase の SQL Editor で流す SQL → .cache/annotations/<バッチ>.sql([--max-bytes]、既定 50 KB)
//             --batch full-5.5b なら、試行と 5.5b の全バッチをまとめて data/annotations/sql/full-5.5b/ に部品と manifest.json
//             --batch basic-<株の id> なら、その株の basic の全バッチをまとめて data/annotations/sql/basic-<株の id>/ に
//             ([--before-ref <コミット>] 流す前の本番の中身として、その時点の annotations.json を使う)
//   sql-retag --base <コミット>: retag のあと、role_tags・role_tags_go が変わる遺伝子だけを入れ直す SQL
//             → data/annotations/sql/retag-<対応表の版>/ に部品と manifest.json(--batch 不要。check --batch retag-<版> で確かめる)
// 取り方の決まりは docs/DATA_SOURCES.md 4章(順番に、間をあけて、429 は待ってやり直す)。

import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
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
  stateOf,
  toSqlBundle,
  toSqlRetag,
  RETAG_FIELDS,
  toSqlParts,
  SQL_PART_MAX_BYTES,
  validateRoleTagMap,
  mapRoleTags,
  roleTagRows,
  type GoTerm,
  type Candidate,
  type DetailEntry,
  type GeneAnnotation,
  type RoleTagMap,
  type Selected,
  type Stratum,
  type SummaryEntry,
} from "./lib/annotations.js";
import type { GeneratedGene } from "./lib/verify.js";
import { initialFileStrainId, uniprotCacheKeys, type StrainEntry } from "./lib/strains.js";

const SEARCH = "https://rest.uniprot.org/uniprotkb/search";
/** UniProt への問い合わせの間隔(控えめに。DATA_SOURCES.md 4章) */
const UNIPROT_INTERVAL_MS = 1000;
const UNIPROT_BATCH = 100;
const ROLE_TAG_MAP = join("data", "role-tag-map.json");
/** 照合に失敗して詳細から外す遺伝子(理由つき。DESIGN.md 7.12) */
const EXCLUDED_PATH = join("data", "annotations", "excluded.json");

interface StrainsDoc {
  strains: StrainEntry[];
}
interface ExcludedDoc {
  note: string;
  genes: { key: string; reason: string }[];
}

async function excludedFailed(): Promise<string[]> {
  return (await readJson<ExcludedDoc>(EXCLUDED_PATH)).genes.map((g) => g.key);
}
interface GeneratedDoc {
  meta: { accession: string; ncbiUpdateDate: string; retrievedAt: string; uniprotRelease: string };
  genes: GeneratedGene[];
}
interface SampleDoc {
  batch: string;
  /** basic: 名前・UniProt・役割タグだけ(要約・原文なし。SPEC.md 7章) */
  mode?: "basic";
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

/** 公開している株(と、extra に挙げた準備中の株)の全遺伝子(株・DNA 分子つき)と、NCBI の取得の記録 */
async function loadGenes(extra: readonly string[] = []) {
  const strains = await readJson<StrainsDoc>(join("data", "strains.json"));
  const genes: (GeneratedGene & { strainId: string; repliconId: string; accession: string; plasmid: boolean })[] = [];
  const ncbi = new Map<string, GeneratedDoc["meta"]>();
  for (const s of strains.strains.filter((x) => x.available || extra.includes(x.id))) {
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
  for (const name of (await readdir("data")).sort()) {
    const strainId = initialFileStrainId(name);
    if (!strainId) continue;
    const doc = await readJson<{ genes: { locusTag: string }[] }>(join("data", name));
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

type LoadedGene = Awaited<ReturnType<typeof loadGenes>>["genes"][number];

/** Swiss-Prot か TrEMBL かは、fetch-genes の UniProt のキャッシュで分かる */
async function reviewedMap(extra: readonly string[] = []): Promise<Map<string, boolean>> {
  const reviewed = new Map<string, boolean>();
  const strains = (await readJson<StrainsDoc>(join("data", "strains.json"))).strains;
  const files = strains
    .filter((s) => s.available || extra.includes(s.id))
    .flatMap(uniprotCacheKeys)
    .map((k) => `${k}.json`);
  for (const f of files) {
    const doc = await readJson<{ entries: { accession: string; reviewed: boolean }[] }>(
      join(".cache", "uniprot", f),
    ).catch(() => {
      throw new Error(
        `UniProt のキャッシュがありません: .cache/uniprot/${f}。先に npm run fetch-genes を流してください`,
      );
    });
    for (const e of doc.entries) reviewed.set(e.accession, e.reviewed);
  }
  return reviewed;
}

/** 対象にできる遺伝子なら候補にする(照合できていない UniProt・キャッシュにない番号は null) */
function toCandidate(g: LoadedGene, reviewed: Map<string, boolean>): Candidate | null {
  let status: Candidate["status"];
  if (g.uniprotId && g.uniprotCheck === "verified") {
    const r = reviewed.get(g.uniprotId);
    if (r === undefined) return null;
    status = r ? "swissprot" : "trembl";
  } else if (!g.uniprotId) {
    status = "none";
  } else {
    return null;
  }
  return {
    strainId: g.strainId,
    repliconId: g.repliconId,
    accession: g.accession,
    locusTag: g.locusTag,
    symbol: g.symbol,
    uniprotId: status === "none" ? null : g.uniprotId,
    status,
    plasmid: g.plasmid,
  };
}

async function cmdSelect(batch: string) {
  const reviewed = await reviewedMap();
  const { genes } = await loadGenes();
  const initial = await initialKeys();
  const excluded = new Set([...initial, ...(await excludedFailed())]);
  const candidates: Candidate[] = [];
  for (const g of genes) {
    if (excluded.has(key(g))) continue;
    const c = toCandidate(g, reviewed);
    if (c) candidates.push(c);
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

/** 5.5b のバッチ(DESIGN.md 5.2)。名前は `full-5.5b.01` から */
const FULL_PREFIX = "full-5.5b";
const FULL_BATCH_SIZE = 200;
const PILOT_BATCH = "pilot-5.5a";

/** 5.5b のバッチの一覧(data/annotations/ にあるもの、番号の順) */
async function fullBatches(): Promise<string[]> {
  const names = await readdir(join("data", "annotations")).catch(() => [] as string[]);
  return names.filter((n) => n.startsWith(`${FULL_PREFIX}.`) && /\.\d+$/.test(n)).sort();
}

async function cmdPlanFull() {
  const reviewed = await reviewedMap();
  const { genes } = await loadGenes();
  const initial = await initialKeys();
  const pilot = await readJson<SampleDoc>(join(batchDir(PILOT_BATCH), "sample.json"));
  const excluded = new Set([...initial, ...(await excludedFailed()), ...pilot.genes.map(key)]);
  const targets: Selected[] = [];
  const skipped: string[] = [];
  for (const g of genes) {
    if (excluded.has(key(g))) continue;
    const c = toCandidate(g, reviewed);
    if (!c) {
      skipped.push(key(g));
      continue;
    }
    targets.push({ ...c, stratum: g.plasmid ? "プラスミド" : "染色体" });
  }
  if (skipped.length > 0) throw new Error(`対象にできない遺伝子があります: ${skipped.join(", ")}`);
  const existing = await fullBatches();
  if (existing.length > 0)
    throw new Error(`5.5b のバッチがもうあります(${existing.length} 個)。作り直すなら消してから`);
  const n = Math.ceil(targets.length / FULL_BATCH_SIZE);
  const width = String(n).length < 2 ? 2 : String(n).length;
  for (let i = 0; i < n; i++) {
    const batch = `${FULL_PREFIX}.${String(i + 1).padStart(width, "0")}`;
    const part = targets.slice(i * FULL_BATCH_SIZE, (i + 1) * FULL_BATCH_SIZE);
    const doc: SampleDoc = {
      batch,
      seed: 0,
      note: `タスク5.5b のバッチ ${i + 1} / ${n}。scripts/annotations.ts plan-full が、初期データ・試行・照合に失敗した遺伝子を除く全遺伝子を「株 → DNA 分子 → 位置」の順に並べ、${FULL_BATCH_SIZE} 件ずつに分けた。範囲: ${key(part[0]!)} 〜 ${key(part[part.length - 1]!)}。手で直さない`,
      strata: [],
      excluded: [],
      genes: part,
    };
    await mkdir(batchDir(batch), { recursive: true });
    await writeFile(join(batchDir(batch), "sample.json"), json(doc));
  }
  console.log(`対象 ${targets.length} 件を ${n} バッチに分けた(除外 ${excluded.size} 件)`);
}

/** 新しい株の basic のバッチ(DESIGN.md 7.12)。名前は `basic-<株の id>.01` から */
const BASIC_PREFIX = "basic";
const basicPrefix = (strainId: string) => `${BASIC_PREFIX}-${strainId}`;

/** その株の basic のバッチの一覧(番号の順) */
async function basicBatches(strainId: string): Promise<string[]> {
  const names = await readdir(join("data", "annotations")).catch(() => [] as string[]);
  return names.filter((n) => n.startsWith(`${basicPrefix(strainId)}.`) && /\.\d+$/.test(n)).sort();
}

async function cmdPlanBasic(strainId: string) {
  const strains = (await readJson<StrainsDoc>(join("data", "strains.json"))).strains;
  if (!strains.some((s) => s.id === strainId)) throw new Error(`株が見つかりません: ${strainId}`);
  const reviewed = await reviewedMap([strainId]);
  const { genes } = await loadGenes([strainId]);
  const initial = await initialKeys();
  const excluded = new Set([...initial, ...(await excludedFailed())]);
  const targets: Selected[] = [];
  const skipped: string[] = [];
  for (const g of genes) {
    if (g.strainId !== strainId || excluded.has(key(g))) continue;
    const c = toCandidate(g, reviewed);
    if (!c) {
      skipped.push(key(g));
      continue;
    }
    targets.push({ ...c, stratum: g.plasmid ? "プラスミド" : "染色体" });
  }
  if (skipped.length > 0)
    throw new Error(
      `対象にできない遺伝子があります(照合に失敗した遺伝子は ${EXCLUDED_PATH} に理由つきで足す): ${skipped.join(", ")}`,
    );
  if (targets.length === 0) throw new Error(`対象の遺伝子がありません: ${strainId}`);
  const existing = await basicBatches(strainId);
  if (existing.length > 0)
    throw new Error(`${basicPrefix(strainId)} のバッチがもうあります(${existing.length} 個)。作り直すなら消してから`);
  const n = Math.ceil(targets.length / FULL_BATCH_SIZE);
  const width = Math.max(2, String(n).length);
  for (let i = 0; i < n; i++) {
    const batch = `${basicPrefix(strainId)}.${String(i + 1).padStart(width, "0")}`;
    const part = targets.slice(i * FULL_BATCH_SIZE, (i + 1) * FULL_BATCH_SIZE);
    const doc: SampleDoc = {
      batch,
      mode: "basic",
      seed: 0,
      note: `basic(名前・UniProt・役割タグ。要約なし)のバッチ ${i + 1} / ${n}。scripts/annotations.ts plan-basic が、初期データ・照合に失敗した遺伝子を除く ${strainId} の全遺伝子を「DNA 分子 → 位置」の順に並べ、${FULL_BATCH_SIZE} 件ずつに分けた。範囲: ${key(part[0]!)} 〜 ${key(part[part.length - 1]!)}。手で直さない`,
      strata: [],
      excluded: [],
      genes: part,
    };
    await mkdir(batchDir(batch), { recursive: true });
    await writeFile(join(batchDir(batch), "sample.json"), json(doc));
  }
  console.log(`${strainId}: 対象 ${targets.length} 件を ${n} バッチに分けた(除外 ${excluded.size} 件)`);
}

/** 初期データの詳細のバッチ(提案 C。DESIGN.md 7.12)。basic と同じ作りで、名前は basic-initial.01 */
const INITIAL_BATCH = `${basicPrefix("initial")}.01`;

async function cmdPlanInitial() {
  const reviewed = await reviewedMap();
  const { genes } = await loadGenes();
  const initial = await initialKeys();
  // 手書きの初期データの UniProt の番号(株の id/番号 → 番号)。取り込みの照合で付いた番号と同じかを確かめる
  const curated = new Map<string, string | null>();
  for (const name of (await readdir("data")).sort()) {
    const strainId = initialFileStrainId(name);
    if (!strainId) continue;
    const doc = await readJson<{ genes: { locusTag: string; uniprotId: string | null }[] }>(join("data", name));
    for (const g of doc.genes) curated.set(`${strainId}/${g.locusTag}`, g.uniprotId ?? null);
  }
  const targets: Selected[] = [];
  const problems: string[] = [];
  for (const g of genes) {
    if (!initial.has(key(g))) continue;
    const c = toCandidate(g, reviewed);
    if (!c) {
      problems.push(`${key(g)}: 照合の状態が使えない(${g.uniprotCheck ?? "なし"})`);
      continue;
    }
    const hand = curated.get(key(g)) ?? null;
    if (c.uniprotId !== hand)
      problems.push(`${key(g)}: 取り込みの UniProt ${c.uniprotId ?? "なし"} ≠ 初期データ ${hand ?? "なし"}`);
    targets.push({ ...c, stratum: g.plasmid ? "プラスミド" : "染色体" });
  }
  const missing = [...initial].filter((k) => !targets.some((t) => key(t) === k));
  for (const k of missing) problems.push(`${k}: 全遺伝子の一覧に見つからない`);
  if (problems.length > 0) throw new Error(`初期データの照合で止めました:\n${problems.join("\n")}`);
  if (existsSync(batchDir(INITIAL_BATCH))) throw new Error(`${INITIAL_BATCH} がもうあります。作り直すなら消してから`);
  const doc: SampleDoc = {
    batch: INITIAL_BATCH,
    mode: "basic",
    seed: 0,
    note: `初期データの遺伝子の basic(名前・UniProt・役割タグ。要約なし。提案 C)。scripts/annotations.ts plan-initial が、data/genes_initial*.json の ${targets.length} 遺伝子を「株 → DNA 分子 → 位置」の順に並べた。UniProt の番号は、取り込みの照合の番号と初期データの番号が全件一致することを確かめた。手で直さない`,
    strata: [],
    excluded: [],
    genes: targets,
  };
  await mkdir(batchDir(INITIAL_BATCH), { recursive: true });
  await writeFile(join(batchDir(INITIAL_BATCH), "sample.json"), json(doc));
  console.log(`初期データ: ${targets.length} 件を ${INITIAL_BATCH} にした(UniProt の番号は全件一致)`);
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
  const basic = sample.mode === "basic";
  const { cache, entries } = await loadEntries(batch);
  const { genes, ncbi } = await loadGenes([...new Set(sample.genes.map((g) => g.strainId))]);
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
    } else if (entry?.functionText && !basic) {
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
      basic,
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
    sample.strata.length > 0
      ? `遺伝子: ${out.length}(層: ${sample.strata.map((x) => `${x.name} ${x.count}`).join("、")})`
      : `遺伝子: ${out.length}(Swiss-Prot ${sample.genes.filter((g) => g.status === "swissprot").length}、TrEMBL ${sample.genes.filter((g) => g.status === "trembl").length}、UniProt なし ${sample.genes.filter((g) => g.status === "none").length})`,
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
  if (batch.startsWith(RETAG_PREFIX)) {
    const problems = await checkRetag(batch);
    if (problems.length > 0) {
      console.error(problems.map((p) => `- ${p}`).join("\n"));
      process.exitCode = 1;
    } else
      console.log("確認: retag の SQL の部品と manifest は、base と今の annotations.json から作り直したものと同じ");
    return;
  }
  if (isBundlePrefix(batch)) {
    const { problems, at } = await checkBundle(batch);
    if (problems.length > 0) {
      console.error(problems.map((p) => `- ${p}`).join("\n"));
      process.exitCode = 1;
    } else
      console.log(
        at
          ? `確認: SQL の部品と manifest は、${at} の時点の annotations.json から作り直したものと同じ(その後の役割タグの作り直しは retag の部品が入れる)`
          : "確認: SQL の部品と manifest は annotations.json から作り直したものと同じ",
      );
    return;
  }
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

/** コミット済みの annotations.json のキーワード・GO から、今の対応表で role_tags を作り直す(DESIGN.md 7.12) */
async function cmdRetag(batch: string) {
  const path = join(batchDir(batch), "annotations.json");
  const doc = await readJson<AnnotationsDoc>(path);
  const map = await readJson<RoleTagMap>(ROLE_TAG_MAP);
  const errors = validateRoleTagMap(map);
  if (errors.length > 0) throw new Error(`対応表: ${errors.join("、")}`);
  if (!map.approved) throw new Error("対応表が未承認です");
  let changed = 0;
  for (const g of doc.genes) {
    const uniprot = g.fields.find((f) => f.field === "uniprot_id");
    if (!uniprot) continue; // UniProt がなければタグを付けない(SPEC.md 7章)
    const value = (f: string) => g.fields.find((x) => x.field === f)?.value;
    const at = g.fields.findIndex((f) => f.field === "role_tags");
    if (at < 0) throw new Error(`${key(g)}: role_tags の項目がありません(build で作り直す)`);
    const old = g.fields[at]!;
    const rows = roleTagRows(
      map,
      (value("keywords") ?? []) as Parameters<typeof mapRoleTags>[1],
      (value("go_ids") ?? []) as GoTerm[],
      String(uniprot.value),
      old.retrievedAt,
    );
    // role_tags と role_tags_go を、role_tags の位置に入れ直す(ほかの項目は変えない)
    const before = JSON.stringify(g.fields.filter((f) => f.field === "role_tags" || f.field === "role_tags_go"));
    const rest = g.fields.filter((f) => f.field !== "role_tags_go");
    const i = rest.findIndex((f) => f.field === "role_tags");
    rest.splice(i, 1, ...rows.map((r) => ({ ...r, sourceId: old.sourceId })));
    g.fields = rest;
    if (before !== JSON.stringify(rows.map((r) => ({ ...r, sourceId: old.sourceId })))) changed++;
  }
  doc.meta.roleTagMap = map.version;
  await writeFile(path, json(doc));
  console.log(`${batch}: role_tags・role_tags_go を作り直した(変わった遺伝子 ${changed} / ${doc.genes.length})`);
}

async function cmdSql(batch: string, maxBytes: number, beforeRef: string | null) {
  if (isBundlePrefix(batch)) return cmdSqlBundle(batch, maxBytes, beforeRef);
  const doc = await readJson<AnnotationsDoc>(join(batchDir(batch), "annotations.json"));
  const parts = toSqlParts(batch, doc.genes, maxBytes);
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

/** まとめて流す部品の置き場所。full-5.5b は試行(産物名を足したので入れ直す)と 5.5b の全バッチ、basic-<株の id> はその株の全バッチ */
const bundleDirOf = (prefix: string) => join("data", "annotations", "sql", prefix);
const isBundlePrefix = (batch: string) => batch === FULL_PREFIX || /^basic-[a-z0-9-]+$/.test(batch);

async function bundleBatches(prefix: string): Promise<{ names: string[]; title: string }> {
  if (prefix === FULL_PREFIX)
    return {
      names: [PILOT_BATCH, ...(await fullBatches())],
      title: `全遺伝子の詳細 ${FULL_PREFIX}(試行 ${PILOT_BATCH} の入れ直しを含む)`,
    };
  const strainId = prefix.slice(BASIC_PREFIX.length + 1);
  const names = await basicBatches(strainId);
  if (names.length === 0) throw new Error(`${prefix} のバッチがありません(先に plan-basic)`);
  return { names, title: `全遺伝子の詳細 ${prefix}(名前・UniProt・役割タグ)` };
}
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

interface BundleManifest {
  note: string;
  title: string;
  maxBytes: number;
  before: { ref: string | null; genes: number; fields: number; note: string };
  sources: { batch: string; annotationsSha256: string; genes: number; fields: number }[];
  files: {
    index: number;
    file: string;
    batches: string[];
    bytes: number;
    sha256: string;
    expected: { genes: number; fields: number };
  }[];
  totals: { files: number; bytes: number; genes: number; fields: number };
}

/** git の ref の時点の annotations.json の中身(なければ null) */
function annotationsTextAt(ref: string, batch: string): string | null {
  try {
    return execFileSync("git", ["show", `${ref}:data/annotations/${batch}/annotations.json`], {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    return null;
  }
}

/** git の ref の時点の annotations.json(なければ null) */
function annotationsAt(ref: string, batch: string): AnnotationsDoc | null {
  const text = annotationsTextAt(ref, batch);
  return text === null ? null : (JSON.parse(text) as AnnotationsDoc);
}

/** annotations.json の中身。at があれば、その git の ref の時点のもの(古い部品の確かめ用) */
async function annotationsText(batch: string, at: string | null): Promise<string> {
  const text = at
    ? annotationsTextAt(at, batch)
    : await readFile(join(batchDir(batch), "annotations.json"), "utf8").catch(() => null);
  if (text === null)
    throw new Error(`annotations.json がありません: ${batch}${at ? `(${at} の時点)` : "(先に build)"}`);
  return text;
}

/** 全遺伝子の詳細のバッチのうち、names にないもの(保存先にもう入っている前提のもの) */
async function otherBatches(names: readonly string[]): Promise<string[]> {
  const all = (await readdir(join("data", "annotations")).catch(() => [] as string[])).filter(
    (n) => /^(pilot|full|basic)-/.test(n) && (n === PILOT_BATCH || /\.\d+$/.test(n)),
  );
  return all.filter((n) => !names.includes(n)).sort();
}

async function makeBundle(prefix: string, maxBytes: number, beforeRef: string | null, at: string | null = null) {
  const { names, title } = await bundleBatches(prefix);
  const batches: { batchId: string; genes: GeneAnnotation[]; text: string }[] = [];
  for (const b of names) {
    const text = await annotationsText(b, at);
    batches.push({ batchId: b, genes: (JSON.parse(text) as AnnotationsDoc).genes, text });
  }
  const beforeDocs = beforeRef
    ? names.flatMap((b) => {
        const d = annotationsAt(beforeRef, b);
        return d ? [{ batchId: b, genes: d.genes }] : [];
      })
    : [];
  // basic の株: 表にはほかのバッチ(試行・5.5b・先に入れた株)がもう入っている。それも流す前の中身として数える
  // (確かめの問い合わせは表全体の件数のため)。ほかのバッチは、コミット済みの annotations.json のとおり本番にある前提
  // at(古い部品の確かめ)のときは、その時点にあったバッチだけ(あとから足した株のバッチは数えない)
  const others =
    prefix === FULL_PREFIX
      ? []
      : (await otherBatches(names)).filter((b) => at === null || annotationsTextAt(at, b) !== null);
  for (const b of others) {
    const d = JSON.parse(await annotationsText(b, at)) as AnnotationsDoc;
    beforeDocs.unshift({ batchId: b, genes: d.genes });
  }
  const before = stateOf(beforeDocs);
  const files = toSqlBundle(batches, { maxBytes, title, before });
  const width = Math.max(3, String(files.length).length);
  const beforeTotals = {
    genes: before.size,
    fields: [...before.values()].reduce((n, v) => n + v.fields, 0),
  };
  const manifest: BundleManifest = {
    note: `scripts/annotations.ts sql --batch ${prefix} が作った。手で直さない。files を index の順に流し、各ファイルの最後の表(遺伝子の累計・項目の累計)を expected と比べる。どのファイルも何度流しても同じ結果`,
    title,
    maxBytes,
    before: {
      ref: beforeRef,
      ...beforeTotals,
      note:
        (others.length > 0
          ? `流す前の本番の表には、ほかのバッチ(${others[0]} 〜 ${others[others.length - 1]}、${others.length} 個)がコミット済みの annotations.json のとおり入っているとした。`
          : "") +
        (beforeRef
          ? `流す前の本番の表の中身として、コミット ${beforeRef} の時点の annotations.json を使った(本番の値と一致を確かめたもの)。expected はここから順に流した場合の値`
          : others.length > 0
            ? "このバッチの分は、流す前は表にないとした。expected はここから順に流した場合の値"
            : "流す前の表は空とした"),
    },
    sources: batches.map((b) => ({
      batch: b.batchId,
      annotationsSha256: sha256(b.text),
      genes: b.genes.length,
      fields: b.genes.reduce((n, g) => n + g.fields.length, 0),
    })),
    files: files.map((f, i) => ({
      index: i + 1,
      file: `${String(i + 1).padStart(width, "0")}.sql`,
      batches: f.batches,
      bytes: Buffer.byteLength(f.sql),
      sha256: sha256(f.sql),
      expected: f.expected,
    })),
    totals: {
      files: files.length,
      bytes: files.reduce((n, f) => n + Buffer.byteLength(f.sql), 0),
      genes: files[files.length - 1]?.expected.genes ?? 0,
      fields: files[files.length - 1]?.expected.fields ?? 0,
    },
  };
  return { files, manifest };
}

async function cmdSqlBundle(prefix: string, maxBytes: number, beforeRef: string | null) {
  const bundleDir = bundleDirOf(prefix);
  const { files, manifest } = await makeBundle(prefix, maxBytes, beforeRef);
  await rm(bundleDir, { recursive: true, force: true }); // 上限を変えたときに古い部品が残らないように
  await mkdir(bundleDir, { recursive: true });
  for (const [i, f] of files.entries()) await writeFile(join(bundleDir, manifest.files[i]!.file), f.sql);
  await writeFile(join(bundleDir, "manifest.json"), json(manifest));
  console.log(
    `${bundleDir}: ${manifest.totals.files} ファイル、${manifest.totals.bytes} バイト(上限 ${maxBytes})。流す前 遺伝子 ${manifest.before.genes}・項目 ${manifest.before.fields} → 流したあと 遺伝子 ${manifest.totals.genes}・項目 ${manifest.totals.fields}`,
  );
}

/**
 * 置いてある部品と manifest が、annotations.json から作り直したものと同じか。
 * あとで役割タグを作り直した(retag の部品がある)なら、その元のコミットの時点の annotations.json で作り直して比べる
 * (流し終えた部品は、流したときの姿のまま残す。今の正本との差は retag の部品が入れる)
 */
async function checkBundle(prefix: string): Promise<{ problems: string[]; at: string | null }> {
  const bundleDir = bundleDirOf(prefix);
  const saved = await readJsonOr<BundleManifest | null>(join(bundleDir, "manifest.json"), null);
  if (!saved) return { problems: [], at: null };
  const at = await bundleSnapshotRef(saved);
  const { files, manifest } = await makeBundle(prefix, saved.maxBytes, saved.before.ref, at);
  const problems: string[] = [];
  if (json(manifest) !== json(saved))
    problems.push(`${bundleDir}/manifest.json が作り直したものと違う(sql を流し直す)`);
  const present = (await readdir(bundleDir)).filter((n) => n.endsWith(".sql")).sort();
  const expectedNames = manifest.files.map((f) => f.file);
  if (present.join(",") !== expectedNames.join(","))
    problems.push(`${bundleDir} の .sql のファイルの並びが manifest と違う`);
  for (const [i, f] of files.entries()) {
    const text = await readFile(join(bundleDir, manifest.files[i]!.file), "utf8").catch(() => null);
    if (text !== f.sql) problems.push(`${bundleDir}/${manifest.files[i]!.file} が作り直したものと違う`);
  }
  return { problems, at };
}

/**
 * 部品の元の annotations.json が今のものと違うとき、それを含む retag の部品の元のコミット(base)を返す。
 * 今のものと同じなら null。どの retag の base でも一致しなければ null(作り直したものと違う、として落ちる)
 */
async function bundleSnapshotRef(saved: BundleManifest): Promise<string | null> {
  const current = await Promise.all(saved.sources.map((s) => annotationsText(s.batch, null).then(sha256)));
  if (saved.sources.every((s, i) => s.annotationsSha256 === current[i])) return null;
  for (const r of await retagManifests()) {
    const ok = saved.sources.every((s) => {
      const t = annotationsTextAt(r.base.ref, s.batch);
      return t !== null && sha256(t) === s.annotationsSha256;
    });
    if (ok) return r.base.ref;
  }
  return null;
}

// ---------- 役割タグの作り直しの SQL(Q-24・Q-29。DESIGN.md 7.11) ----------

interface RetagManifest {
  note: string;
  title: string;
  roleTagMap: string;
  maxBytes: number;
  base: { ref: string; note: string };
  before: { genes: number; fields: number };
  changes: {
    genes: number;
    roleTagsChanged: number;
    roleTagsGoAdded: number;
    roleTagsGoChanged: number;
    roleTagsGoRemoved: number;
  };
  sources: { batch: string; annotationsSha256: string }[];
  files: {
    index: number;
    file: string;
    genes: number;
    bytes: number;
    sha256: string;
    expected: { genes: number; fields: number };
  }[];
  totals: { files: number; bytes: number; genes: number; fields: number };
}

const RETAG_PREFIX = "retag-";

async function retagManifests(): Promise<RetagManifest[]> {
  const dir = join("data", "annotations", "sql");
  const names = (await readdir(dir).catch(() => [] as string[])).filter((n) => n.startsWith(RETAG_PREFIX)).sort();
  const out: RetagManifest[] = [];
  for (const n of names) {
    const m = await readJsonOr<RetagManifest | null>(join(dir, n, "manifest.json"), null);
    if (m) out.push(m);
  }
  return out;
}

/** 本番に入っているバッチ全部(試行・5.5b・basic) */
async function loadedBatches(): Promise<string[]> {
  return otherBatches([]);
}

/**
 * base(本番の中身と一致を確かめたコミット)の annotations.json と今のものを比べ、
 * role_tags・role_tags_go が変わる遺伝子だけを入れ直す SQL を作る。
 * 変わらない遺伝子の role_tags は、出典の版と derived_from だけが違う(ほかの項目は同じ)ことを確かめ、
 * 1つ目のファイルの最初の update でまとめて直す(role_tags_go は出典の版だけ、2つ目の update で)
 */
async function makeRetag(base: string, maxBytes: number) {
  const map = await readJson<RoleTagMap>(ROLE_TAG_MAP);
  const release = `role-tag-map ${map.version}`;
  const preamble =
    `-- 全遺伝子の role_tags の出典の版を ${map.version} に、derived_from を keywords に(役割タグはキーワードだけから。GO の穴埋めは role_tags_go)\n` +
    `update public.gene_annotation_fields set source_release = '${release}', derived_from = 'keywords' ` +
    `where field = 'role_tags' and (source_release is distinct from '${release}' or derived_from is distinct from 'keywords');\n` +
    `-- role_tags_go も出典の版だけを ${map.version} に(値が同じ遺伝子は入れ直さない)\n` +
    `update public.gene_annotation_fields set source_release = '${release}' ` +
    `where field = 'role_tags_go' and source_release is distinct from '${release}';`;
  // base の時点にあるバッチだけ(base のあとに足したバッチは、そのバッチの部品が今の対応表で入れる)
  const names = (await loadedBatches()).filter((b) => annotationsTextAt(base, b) !== null);
  if (names.length === 0) throw new Error(`${base} の時点の annotations.json がありません`);
  const changed: GeneAnnotation[] = [];
  const oldRows = new Map<string, number>();
  const counts = { genes: 0, roleTagsChanged: 0, roleTagsGoAdded: 0, roleTagsGoChanged: 0, roleTagsGoRemoved: 0 };
  const sources: RetagManifest["sources"] = [];
  let beforeGenes = 0;
  let beforeFields = 0;
  const pick = (g: GeneAnnotation, f: string) => g.fields.find((x) => x.field === f);
  for (const b of names) {
    const text = await annotationsText(b, null);
    sources.push({ batch: b, annotationsSha256: sha256(text) });
    const cur = (JSON.parse(text) as AnnotationsDoc).genes;
    const old = annotationsAt(base, b)!;
    beforeGenes += old.genes.length;
    beforeFields += old.genes.reduce((n, g) => n + g.fields.length, 0);
    const oldByKey = new Map(old.genes.map((g) => [key(g), g]));
    if (oldByKey.size !== cur.length || cur.some((g) => !oldByKey.has(key(g))))
      throw new Error(`${b}: 遺伝子の顔ぶれが ${base} と違います(retag ではなく sql で入れ直す)`);
    for (const g of cur) {
      const o = oldByKey.get(key(g))!;
      const rest = (x: GeneAnnotation) =>
        JSON.stringify(x.fields.filter((f) => !(RETAG_FIELDS as readonly string[]).includes(f.field)));
      if (rest(g) !== rest(o) || g.repliconId !== o.repliconId)
        throw new Error(
          `${key(g)}: role_tags・role_tags_go のほかの項目が ${base} と違います(retag ではなく sql で入れ直す)`,
        );
      const rt = pick(g, "role_tags");
      const ort = pick(o, "role_tags");
      const go = pick(g, "role_tags_go");
      const ogo = pick(o, "role_tags_go");
      // update のあとの本番の role_tags(出典の版と derived_from だけ直したもの)
      const afterUpdate = ort ? { ...ort, sourceRelease: release, derivedFrom: "keywords" } : undefined;
      const sameRt = JSON.stringify(rt) === JSON.stringify(afterUpdate);
      // role_tags_go も、出典の版は最初の update で直る
      const goAfterUpdate = ogo ? { ...ogo, sourceRelease: release } : undefined;
      const sameGo = JSON.stringify(go) === JSON.stringify(goAfterUpdate);
      if (sameRt && sameGo) continue;
      counts.genes++;
      if (JSON.stringify(rt?.value) !== JSON.stringify(ort?.value)) counts.roleTagsChanged++;
      if (go && !ogo) counts.roleTagsGoAdded++;
      else if (!go && ogo) counts.roleTagsGoRemoved++;
      else if (!sameGo) counts.roleTagsGoChanged++;
      oldRows.set(key(g), (ort ? 1 : 0) + (ogo ? 1 : 0));
      changed.push({ ...g, fields: g.fields.filter((f) => (RETAG_FIELDS as readonly string[]).includes(f.field)) });
    }
  }
  const title = `役割タグの作り直し(対応表 ${map.version}。Q-24・Q-29)`;
  const files = toSqlRetag(changed, {
    maxBytes,
    title,
    preamble,
    before: { genes: beforeGenes, fields: beforeFields },
    oldRows: (g) => oldRows.get(key(g)) ?? 0,
  });
  const width = Math.max(3, String(files.length).length);
  const manifest: RetagManifest = {
    note: "scripts/annotations.ts sql-retag が作った。手で直さない。files を index の順に流し、各ファイルの最後の表(遺伝子の累計・項目の累計)を expected と比べる。どのファイルも何度流しても同じ結果",
    title,
    roleTagMap: map.version,
    maxBytes,
    base: {
      ref: base,
      note: `流す前の本番の表の中身は、コミット ${base} の時点の annotations.json(全バッチ)のとおりとした(test:rls・check-tags で一致を確かめたもの)。変わる遺伝子だけ role_tags・role_tags_go を消して入れ直す`,
    },
    before: { genes: beforeGenes, fields: beforeFields },
    changes: counts,
    sources,
    files: files.map((f, i) => ({
      index: i + 1,
      file: `${String(i + 1).padStart(width, "0")}.sql`,
      genes: f.genes,
      bytes: Buffer.byteLength(f.sql),
      sha256: sha256(f.sql),
      expected: f.expected,
    })),
    totals: {
      files: files.length,
      bytes: files.reduce((n, f) => n + Buffer.byteLength(f.sql), 0),
      genes: files[files.length - 1]?.expected.genes ?? beforeGenes,
      fields: files[files.length - 1]?.expected.fields ?? beforeFields,
    },
  };
  return { files, manifest, dir: bundleDirOf(`${RETAG_PREFIX}${map.version}`) };
}

async function cmdSqlRetag(base: string, maxBytes: number) {
  const { files, manifest, dir } = await makeRetag(base, maxBytes);
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  for (const [i, f] of files.entries()) await writeFile(join(dir, manifest.files[i]!.file), f.sql);
  await writeFile(join(dir, "manifest.json"), json(manifest));
  const c = manifest.changes;
  console.log(
    `${dir}: ${manifest.totals.files} ファイル、${manifest.totals.bytes} バイト(上限 ${maxBytes})。` +
      `変わる遺伝子 ${c.genes}(role_tags の値 ${c.roleTagsChanged}、role_tags_go 追加 ${c.roleTagsGoAdded}・変更 ${c.roleTagsGoChanged}・削除 ${c.roleTagsGoRemoved})。` +
      `流す前 遺伝子 ${manifest.before.genes}・項目 ${manifest.before.fields} → 流したあと 遺伝子 ${manifest.totals.genes}・項目 ${manifest.totals.fields}`,
  );
}

/** 置いてある retag の部品と manifest が、作り直したものと同じか */
async function checkRetag(prefix: string): Promise<string[]> {
  const dir = bundleDirOf(prefix);
  const saved = await readJsonOr<RetagManifest | null>(join(dir, "manifest.json"), null);
  if (!saved) return [`${dir}/manifest.json がありません`];
  const map = await readJson<RoleTagMap>(ROLE_TAG_MAP);
  if (saved.roleTagMap !== map.version) {
    // 前の版の対応表の部品(もう流したもの)は書き換えない。作り直せないので、manifest のとおりかだけを見る
    const problems: string[] = [];
    const present = (await readdir(dir)).filter((n) => n.endsWith(".sql")).sort();
    if (present.join(",") !== saved.files.map((f) => f.file).join(","))
      problems.push(`${dir} の .sql のファイルの並びが manifest と違う`);
    for (const f of saved.files) {
      const text = await readFile(join(dir, f.file), "utf8").catch(() => null);
      if (text === null || sha256(text) !== f.sha256 || Buffer.byteLength(text) !== f.bytes)
        problems.push(`${dir}/${f.file} が manifest の SHA-256・バイト数と違う(前の版の部品は書き換えない)`);
    }
    return problems;
  }
  const { files, manifest, dir: madeDir } = await makeRetag(saved.base.ref, saved.maxBytes);
  const problems: string[] = [];
  if (madeDir !== dir) problems.push(`${dir} は今の対応表の版の置き場所(${madeDir})と違う`);
  if (json(manifest) !== json(saved))
    problems.push(`${dir}/manifest.json が作り直したものと違う(sql-retag を流し直す)`);
  const present = (await readdir(dir)).filter((n) => n.endsWith(".sql")).sort();
  if (present.join(",") !== manifest.files.map((f) => f.file).join(","))
    problems.push(`${dir} の .sql のファイルの並びが manifest と違う`);
  for (const [i, f] of files.entries()) {
    const text = await readFile(join(dir, manifest.files[i]!.file), "utf8").catch(() => null);
    if (text !== f.sql) problems.push(`${dir}/${manifest.files[i]!.file} が作り直したものと違う`);
  }
  return problems;
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      batch: { type: "string" },
      strain: { type: "string" },
      offline: { type: "boolean", default: false },
      "max-bytes": { type: "string" },
      "before-ref": { type: "string" },
      base: { type: "string" },
    },
  });
  const step = positionals[0];
  const batch = values.batch;
  if (step === "plan-full") return cmdPlanFull();
  if (step === "sql-retag") {
    if (!values.base || !/^[0-9a-f]{7,40}$/.test(values.base))
      throw new Error("使い方: npm run annotations -- sql-retag --base <コミット>(本番の中身と一致を確かめたコミット)");
    const maxBytes = values["max-bytes"] ? Number(values["max-bytes"]) : 200_000;
    if (!Number.isInteger(maxBytes) || maxBytes < 10_000) throw new Error("--max-bytes は 10000 以上の整数");
    return cmdSqlRetag(values.base, maxBytes);
  }
  if (step === "plan-initial") return cmdPlanInitial();
  if (step === "plan-basic") {
    if (!values.strain) throw new Error("使い方: npm run annotations -- plan-basic --strain <株の id>");
    return cmdPlanBasic(values.strain);
  }
  if (!step || !batch || !/^[a-z0-9.-]+$/.test(batch)) {
    throw new Error(
      "使い方: npm run annotations -- <select|plan-full|plan-basic|plan-initial|fetch|keywords|build|check|retag|sql> --batch <バッチ> [--offline] [--max-bytes <バイト>] [--before-ref <コミット>]",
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
    case "retag":
      return cmdRetag(batch);
    case "sql": {
      const maxBytes = values["max-bytes"] ? Number(values["max-bytes"]) : SQL_PART_MAX_BYTES;
      if (!Number.isInteger(maxBytes) || maxBytes < 10_000) throw new Error("--max-bytes は 10000 以上の整数");
      return cmdSql(batch, maxBytes, values["before-ref"] ?? null);
    }
    default:
      throw new Error(`知らない手順: ${step}`);
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
