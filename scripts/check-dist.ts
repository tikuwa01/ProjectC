// 配信用のビルド結果(dist/)に、配ってはいけないデータが入っていないかを確かめる(DESIGN.md 4.7・7.5)。
// 使い方: tsx scripts/check-dist.ts [dist のパス]

import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";
import { DEMO_CHUNK, DEMO_ENTRY_TEXT, isDemoBranch } from "./lib/demo.js";
import { neighborsProblem } from "./lib/neighbors.js";
import { tagIndexProblem } from "./lib/tagIndex.js";

export interface Marker {
  /** 何を見つけたら問題か(報告に使う) */
  label: string;
  test: (path: string, content: string) => boolean;
}

/** 周辺の遺伝子の軽いファイル(Q-13。遺伝子の番号を含んでよい。そのかわり許した項目だけ) */
const isNeighbors = (p: string) => p.startsWith("neighbors/");
/** タグの索引(P5-1b。DESIGN.md 7.11。遺伝子の番号とタグの ID だけ) */
const isTagIndex = (p: string) => p.startsWith("tags/");

/** 全遺伝子のファイルの名前の形(例 NC_000913.3.genes、NC_000911.1.genes-abc.json)。株によらない(Q-18) */
export const GENES_FILE_NAME = /[A-Z]{1,2}_?\d+\.\d+\.genes/;

/** JWT の形の文字列のうち、中身(2つ目の部分)の role が service_role のものがあるか */
export function hasServiceRoleJwt(content: string): boolean {
  for (const m of content.matchAll(/eyJ[\w-]+\.(eyJ[\w-]+)\.[\w-]+/g)) {
    try {
      const payload = JSON.parse(Buffer.from(m[1]!, "base64url").toString("utf8")) as { role?: unknown };
      if (payload.role === "service_role") return true;
    } catch {
      // JWT ではなかった
    }
  }
  return false;
}

/** 架空のデータの印の名前(デモの部品の中だけ許すときにも使う) */
const FICTIONAL_LABEL_TEXT = "テスト専用の架空データ";

/** 株によらない印 */
export const MARKERS: Marker[] = [
  { label: "全遺伝子ファイル(ファイル名)", test: (p) => GENES_FILE_NAME.test(p) },
  // 全遺伝子のファイルにだけある項目(初期データ・周辺の遺伝子のファイルにはない。DESIGN.md 7.10)
  { label: "全遺伝子ファイルの中身(sourceSha256)", test: (_p, c) => c.includes('"sourceSha256"') },
  {
    label: "周辺の遺伝子のファイルに、許していない項目がある",
    test: (p, c) => isNeighbors(p) && neighborsProblem(c) !== null,
  },
  {
    label: "タグの索引のファイルに、許していない項目がある",
    test: (p, c) => isTagIndex(p) && tagIndexProblem(c) !== null,
  },
  { label: FICTIONAL_LABEL_TEXT, test: (_p, c) => c.includes("test-fictional-") },
  // 保存先(Supabase)の秘密のキー。ブラウザに配るとすべてのデータを書き換えられる(SPEC.md 6章、DESIGN.md 5.1)
  // 「sb_secret_」の文字だけ(ライブラリやアプリの確かめる処理の中)は問題にしない。後ろにキーの本体が続くものだけ
  { label: "Supabase の秘密のキー(sb_secret_)", test: (_p, c) => /sb_secret_[A-Za-z0-9_-]{16,}/.test(c) },
  { label: "Supabase の管理用のキー(service_role の JWT)", test: (_p, c) => hasServiceRoleJwt(c) },
  { label: "テスト用フォルダの参照", test: (p, c) => p.includes("tests/fixtures") || c.includes("tests/fixtures") },
];

/**
 * 全遺伝子のファイルごとに、初期データに出てこない遺伝子の番号を1つ選び、それを neighbors/ の外で見つけたら問題にする
 * (MG1655 は b0001。DESIGN.md 7.5・7.10)。初期データの文字列に出てくる番号(説明の中の番号を含む)は選ばない。
 */
export async function geneMarkers(generatedDir = "data/generated", dataDir = "data"): Promise<Marker[]> {
  const initialText = (
    await Promise.all(
      (await readdir(dataDir))
        .filter((n) => /^genes_initial.*\.json$/.test(n))
        .map((n) => readFile(join(dataDir, n), "utf8")),
    )
  ).join("\n");
  const files = (await readdir(generatedDir)).filter((n) => n.endsWith(".genes.json")).sort();
  const markers: Marker[] = [];
  for (const name of files) {
    const doc = JSON.parse(await readFile(join(generatedDir, name), "utf8")) as { genes: { locusTag: string }[] };
    const tag = doc.genes.map((g) => g.locusTag).find((t) => !initialText.includes(t));
    if (!tag) throw new Error(`${name}: 初期データに出てこない遺伝子の番号が見つかりません`);
    const quoted = `"${tag}"`;
    markers.push({
      label: `全遺伝子ファイルの中身(${tag})`,
      test: (p, c) => !isNeighbors(p) && !isTagIndex(p) && c.includes(quoted),
    });
  }
  return markers;
}

/**
 * 全遺伝子の詳細(data/annotations/<バッチ>/annotations.json)は配らない(SPEC.md 7章。押したときに Supabase から読む)。
 * バッチごとに、最初の原文(function_en)と要約(summary_ja)の一部を印にする。
 * 配るファイルは latin1 で読むので、要約(日本語)は UTF-8 のバイト列を latin1 にした形で探す。
 */
export async function annotationMarkers(dir = join("data", "annotations")): Promise<Marker[]> {
  const batches = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const markers: Marker[] = [];
  for (const b of batches
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort()) {
    const text = await readFile(join(dir, b, "annotations.json"), "utf8").catch(() => null);
    if (text === null) continue;
    const doc = JSON.parse(text) as { genes: { fields: { field: string; value: unknown }[] }[] };
    const first = (field: string) =>
      doc.genes.flatMap((g) => g.fields).find((f) => f.field === field && typeof f.value === "string")?.value as
        string | undefined;
    const fn = first("function_en");
    const ja = first("summary_ja");
    if (fn) {
      const snippet = fn.slice(0, 60);
      markers.push({ label: `全遺伝子の詳細の原文(${b})`, test: (_p, c) => c.includes(snippet) });
    }
    if (ja) {
      const snippet = Buffer.from([...ja].slice(0, 20).join(""), "utf8").toString("latin1");
      markers.push({ label: `全遺伝子の詳細の要約(${b})`, test: (_p, c) => c.includes(snippet) });
    }
  }
  return markers;
}

export interface Finding {
  file: string;
  label: string;
}

async function listFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = await Promise.all(
    entries.map((e) => (e.isDirectory() ? listFiles(join(dir, e.name)) : Promise.resolve([join(dir, e.name)]))),
  );
  return files.flat();
}

/** デモ(架空の体の形の7株)を入れないビルドで見る印: デモの部品のファイルと、入口の分岐の文字 */
export const NO_DEMO_MARKER: Marker = {
  label: "架空の体の形の7株のデモ(ブランチのプレビュー専用)",
  test: (p, c) => DEMO_CHUNK.test(p) || c.includes(DEMO_ENTRY_TEXT),
};

export interface CheckOptions {
  /**
   * ブランチのプレビューのビルドで、架空の体の形の7株(?demo=shapes)を入れてよいか(段階 (2) の確認用・一時的。DESIGN.md 4.7)。
   * true なら、架空のデータはデモの部品のファイルの中だけに許す。false(main・手元)なら、デモの部品があれば止める
   */
  demo?: boolean;
}

export async function checkDist(dir: string, markers?: Marker[], opts: CheckOptions = {}): Promise<Finding[]> {
  markers ??= [...MARKERS, ...(await geneMarkers()), ...(await annotationMarkers())];
  if (!opts.demo) markers = [...markers, NO_DEMO_MARKER];
  const findings: Finding[] = [];
  for (const file of await listFiles(dir)) {
    const rel = relative(dir, file).split("\\").join("/");
    const content = await readFile(file, "latin1");
    for (const m of markers) {
      if (opts.demo && m.label === FICTIONAL_LABEL_TEXT && DEMO_CHUNK.test(rel)) continue;
      if (m.test(rel, content)) findings.push({ file: rel, label: m.label });
    }
  }
  return findings;
}

async function main(): Promise<number> {
  const dir = process.argv[2] ?? "dist";
  // ブランチのプレビュー(claude/…)だけ、架空の体の形の7株のデモを許す。main・手元のビルドでは、入っていたら止める
  const demo = isDemoBranch(process.env.WORKERS_CI_BRANCH);
  console.error(`配信ファイルの確認: 架空の体の形の7株のデモを${demo ? "許す(ブランチのプレビュー)" : "許さない"}`);
  const findings = await checkDist(dir, undefined, { demo });
  if (findings.length > 0) {
    console.error(`配信ファイルに、入れてはいけないデータが見つかりました(${dir}):`);
    for (const f of findings) console.error(`  - ${f.file}: ${f.label}`);
    return 1;
  }
  console.error(`配信ファイルの確認: 問題なし(${dir})`);
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().then(
    (code) => process.exit(code),
    (e: unknown) => {
      console.error(e instanceof Error ? e.message : e);
      process.exit(1);
    },
  );
}
