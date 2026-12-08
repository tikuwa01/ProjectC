// タグの索引を作る(P5-1b。DESIGN.md 7.11)。通信しない。
// 使い方: npm run tags            … public/tags/<株の id>.json を書く
//        npm run tags -- --check  … 作り直した結果とコミット済みのファイルを比べ、違えば止まる

import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { geneTags, type RoleTagMap } from "./lib/annotations.js";
import { initialFileStrainId } from "./lib/strains.js";
import { buildTagIndex, formatTagIndex } from "./lib/tagIndex.js";

export const TAGS_DIR = join("public", "tags");
/** 全遺伝子の詳細の正本(SQL で保存先に入れたもの): 試行(pilot-5.5a)・5.5b(full-5.5b.*)・新しい株の basic(basic-<株の id>.*)。重ならない */
const ANNOTATION_BATCH = /^(pilot|full|basic)-/;

interface StrainsFile {
  strains: { id: string; available: boolean; replicons: { refSeqAccession?: string | null }[] }[];
}

/** 作るべき索引(株の id → ファイルの中身)。周辺の遺伝子のファイルがない株は作らない */
export async function buildAll(root = "."): Promise<Map<string, string>> {
  const map = JSON.parse(await readFile(join(root, "data", "role-tag-map.json"), "utf8")) as RoleTagMap;
  const strains = (JSON.parse(await readFile(join(root, "data", "strains.json"), "utf8")) as StrainsFile).strains;

  // 全遺伝子の詳細の role_tags と role_tags_go の和(株の id → 番号 → タグ)
  const annotations = new Map<string, Map<string, string[]>>();
  const annDir = join(root, "data", "annotations");
  const batches = (await readdir(annDir)).filter((n) => ANNOTATION_BATCH.test(n)).sort();
  for (const b of batches) {
    const file = join(annDir, b, "annotations.json");
    if (!existsSync(file)) continue;
    const doc = JSON.parse(await readFile(file, "utf8")) as {
      genes: { strainId: string; locusTag: string; fields: { field: string; value: unknown }[] }[];
    };
    for (const g of doc.genes) {
      const rt = g.fields.find((f) => f.field === "role_tags")?.value;
      if (!Array.isArray(rt)) continue;
      // GO の穴埋め(role_tags_go)との和(Q-24・Q-29。DESIGN.md 7.11)
      const go = g.fields.find((f) => f.field === "role_tags_go")?.value;
      const m = annotations.get(g.strainId) ?? new Map<string, string[]>();
      m.set(g.locusTag, geneTags(map.unknownTag, rt as string[], Array.isArray(go) ? (go as string[]) : []));
      annotations.set(g.strainId, m);
    }
  }

  // 初期データの手書きのタグ
  const initial = new Map<string, Map<string, string[]>>();
  for (const name of (await readdir(join(root, "data"))).filter((n) => /^genes_initial.*\.json$/.test(n)).sort()) {
    const strainId = initialFileStrainId(name);
    if (!strainId) continue;
    const doc = JSON.parse(await readFile(join(root, "data", name), "utf8")) as {
      genes: { locusTag?: string; roleTags?: string[] }[];
    };
    const m = new Map<string, string[]>();
    for (const g of doc.genes) if (g.locusTag) m.set(g.locusTag, g.roleTags ?? []);
    initial.set(strainId, m);
  }

  const out = new Map<string, string>();
  for (const s of strains) {
    // 準備中(available: false)の株も、周辺の遺伝子のファイルがあれば作る(株を足す途中で確かめるため。地図は公開中の株しか読まない)
    const locusTags: string[] = [];
    for (const r of s.replicons) {
      if (!r.refSeqAccession) continue;
      const file = join(root, "public", "neighbors", `${r.refSeqAccession}.json`);
      if (!existsSync(file)) continue;
      const doc = JSON.parse(await readFile(file, "utf8")) as { genes: [string, ...unknown[]][] };
      for (const row of doc.genes) locusTags.push(row[0]);
    }
    if (locusTags.length === 0) continue;
    const doc = buildTagIndex({
      strainId: s.id,
      map,
      locusTags,
      initial: initial.get(s.id) ?? new Map(),
      annotations: annotations.get(s.id) ?? new Map(),
      sources: [
        "data/annotations/{pilot,full,basic}-*/annotations.json(role_tags・role_tags_go)",
        "data/genes_initial*.json(roleTags)",
        "public/neighbors/*.json(地図に出る遺伝子)",
      ],
    });
    out.set(s.id, formatTagIndex(doc));
  }
  return out;
}

async function main(): Promise<number> {
  const check = process.argv.includes("--check");
  const built = await buildAll();
  if (check) {
    const bad: string[] = [];
    for (const [id, text] of built) {
      const file = join(TAGS_DIR, `${id}.json`);
      const now = existsSync(file) ? await readFile(file, "utf8") : null;
      if (now !== text) bad.push(file);
    }
    const extra = existsSync(TAGS_DIR)
      ? (await readdir(TAGS_DIR)).filter((n) => !built.has(n.replace(/\.json$/, ""))).map((n) => join(TAGS_DIR, n))
      : [];
    if (bad.length + extra.length > 0) {
      console.error("タグの索引が材料と合いません。npm run tags で作り直してください:");
      for (const f of [...bad, ...extra]) console.error(`  - ${f}`);
      return 1;
    }
    console.error(`タグの索引: 材料と一致(${built.size}株)`);
    return 0;
  }
  await mkdir(TAGS_DIR, { recursive: true });
  for (const [id, text] of built) {
    await writeFile(join(TAGS_DIR, `${id}.json`), text);
    const tags = (JSON.parse(text) as { tags: Record<string, string[]> }).tags;
    const summary = Object.entries(tags)
      .map(([t, l]) => `${t} ${l.length}`)
      .join("、");
    console.error(`${id}: ${Object.keys(tags).length} タグ(${summary})`);
  }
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
