// 配信用のビルド結果(dist/)に、配ってはいけないデータが入っていないかを確かめる(DESIGN.md 4.7・7.5)。
// 使い方: tsx scripts/check-dist.ts [dist のパス]

import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";
import { neighborsProblem } from "./lib/neighbors.js";

export interface Marker {
  /** 何を見つけたら問題か(報告に使う) */
  label: string;
  test: (path: string, content: string) => boolean;
}

/** 周辺の遺伝子の軽いファイル(Q-13。b番号を含んでよい。そのかわり許した項目だけ) */
const isNeighbors = (p: string) => p.startsWith("neighbors/");

export const MARKERS: Marker[] = [
  { label: "全遺伝子ファイル(ファイル名)", test: (p) => p.includes("NC_000913.3.genes") },
  // 初期20個に含まれない b番号。全遺伝子のデータが混ざると出てくる
  { label: "全遺伝子ファイルの中身(b0001)", test: (p, c) => !isNeighbors(p) && c.includes('"b0001"') },
  {
    label: "周辺の遺伝子のファイルに、許していない項目がある",
    test: (p, c) => isNeighbors(p) && neighborsProblem(c) !== null,
  },
  { label: "テスト専用の架空データ", test: (_p, c) => c.includes("test-fictional-plasmid-strain") },
  { label: "テスト用フォルダの参照", test: (p, c) => p.includes("tests/fixtures") || c.includes("tests/fixtures") },
];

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

export async function checkDist(dir: string, markers: Marker[] = MARKERS): Promise<Finding[]> {
  const findings: Finding[] = [];
  for (const file of await listFiles(dir)) {
    const rel = relative(dir, file).split("\\").join("/");
    const content = await readFile(file, "latin1");
    for (const m of markers) {
      if (m.test(rel, content)) findings.push({ file: rel, label: m.label });
    }
  }
  return findings;
}

async function main(): Promise<number> {
  const dir = process.argv[2] ?? "dist";
  const findings = await checkDist(dir);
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
