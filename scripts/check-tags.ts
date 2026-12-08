// タグの索引(public/tags)と、保存先(Supabase)の役割タグを突き合わせる(P5-1b。DESIGN.md 7.11)。
// 使い方: npm run check-tags   (.env の VITE_SUPABASE_URL と公開用のキーで読むだけ。書かない)
// 索引の遺伝子のうち、初期データ(保存先に入れていない。手書きのタグ)を除くすべてについて、
// 保存先の role_tags と role_tags_go の和(どちらもなければ未分類)と、索引のタグが同じかを比べる。
// その前に、索引か available のある株の DNA 分子(strains.json の present)が、保存先の replicons に
// 同じ長さで入っているかを見る(ないと詳細の SQL が外部キーで止まる。P5-2、2026-12-08)。

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { geneTags, type RoleTagMap } from "./lib/annotations.js";
import { tagIdsByName } from "./lib/tagIndex.js";
import { initialFileName, readStrains } from "./lib/strains.js";

if (existsSync(".env")) process.loadEnvFile(".env");
else if (existsSync(".env.production")) process.loadEnvFile(".env.production");
const url = (process.env.VITE_SUPABASE_URL ?? "").replace(/\/rest\/v1\/?$/, "");
const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "";
if (!url || !key.startsWith("sb_publishable_")) {
  console.error("VITE_SUPABASE_URL と公開用のキー(sb_publishable_…)を .env に入れてください");
  process.exit(1);
}

const PAGE = 1000;

/** 株の項目(role_tags か role_tags_go)を全部読む(番号 → タグ) */
async function tagField(strainId: string, field: string): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  for (let from = 0; ; from += PAGE) {
    const q = `gene_annotation_fields?select=locus_tag,value&field=eq.${field}&strain_id=eq.${encodeURIComponent(strainId)}&order=locus_tag.asc`;
    const res = await fetch(`${url}/rest/v1/${q}`, {
      headers: { apikey: key, Range: `${from}-${from + PAGE - 1}`, "Range-Unit": "items" },
    });
    if (!res.ok && res.status !== 206)
      throw new Error(`${strainId}: ${res.status} ${(await res.text()).slice(0, 200)}`);
    const rows = (await res.json()) as { locus_tag: string; value: unknown }[];
    for (const r of rows) if (Array.isArray(r.value)) out.set(r.locus_tag, r.value as string[]);
    if (rows.length < PAGE) break;
  }
  return out;
}

/** strains.json の present な DNA 分子が、保存先の replicons に同じ長さであるか。食い違いの数を返す */
async function checkReplicons(tagStrains: Set<string>): Promise<number> {
  const raw = JSON.parse(readFileSync(join("data", "strains.json"), "utf8")) as {
    strains: { id: string; replicons: { id: string; length: number | null; present: boolean }[] }[];
  };
  const available = new Set((await readStrains()).filter((s) => s.available).map((s) => s.id));
  const res = await fetch(`${url}/rest/v1/replicons?select=strain_id,replicon_id,length`, { headers: { apikey: key } });
  if (!res.ok) throw new Error(`replicons: ${res.status} ${(await res.text()).slice(0, 200)}`);
  const db = new Map(
    ((await res.json()) as { strain_id: string; replicon_id: string; length: number }[]).map((r) => [
      `${r.strain_id}|${r.replicon_id}`,
      r.length,
    ]),
  );
  let bad = 0;
  for (const s of raw.strains) {
    if (!available.has(s.id) && !tagStrains.has(s.id)) continue;
    for (const r of s.replicons.filter((x) => x.present)) {
      const got = db.get(`${s.id}|${r.id}`);
      if (got === r.length) continue;
      bad++;
      console.log(
        `NG  replicons: ${r.id} が保存先に${got === undefined ? "ない" : `長さ ${got}(strains.json は ${r.length})`}。supabase/migrations の行を SQL Editor で流す`,
      );
    }
  }
  if (bad === 0) console.log(`OK  replicons: 株の DNA 分子がすべて保存先に同じ長さである(保存先 ${db.size} 行)`);
  return bad;
}

/** 正本(data/annotations の各バッチの annotations.json)の role_tags・role_tags_go(株の id → 項目 → 番号 → 値の JSON) */
function canonicalFields(): Map<string, Map<string, Map<string, string>>> {
  const out = new Map<string, Map<string, Map<string, string>>>();
  const dir = join("data", "annotations");
  for (const b of readdirSync(dir)) {
    const file = join(dir, b, "annotations.json");
    if (!existsSync(file)) continue;
    const doc = JSON.parse(readFileSync(file, "utf8")) as {
      genes: { strainId: string; locusTag: string; fields: { field: string; value: unknown }[] }[];
    };
    for (const g of doc.genes)
      for (const f of g.fields) {
        if (f.field !== "role_tags" && f.field !== "role_tags_go") continue;
        const byField = out.get(g.strainId) ?? new Map<string, Map<string, string>>();
        const m = byField.get(f.field) ?? new Map<string, string>();
        m.set(g.locusTag, JSON.stringify(f.value));
        byField.set(f.field, m);
        out.set(g.strainId, byField);
      }
  }
  return out;
}

/** 保存先の値と正本の値の食い違い(項目ごと) */
function fieldDiffs(field: string, db: Map<string, string[]>, canon: Map<string, string> | undefined): string[] {
  const want = canon ?? new Map<string, string>();
  const out: string[] = [];
  for (const [l, v] of want) {
    const got = db.get(l);
    if (got === undefined) out.push(`${field} ${l}: 保存先にない`);
    else if (JSON.stringify(got) !== v) out.push(`${field} ${l}: 正本 ${v} / 保存先 ${JSON.stringify(got)}`);
  }
  for (const l of db.keys()) if (!want.has(l)) out.push(`${field} ${l}: 正本にない(保存先だけ)`);
  return out;
}

function initialLoci(strainId: string): Set<string> {
  const file = join("data", initialFileName(strainId));
  if (!existsSync(file)) return new Set();
  const doc = JSON.parse(readFileSync(file, "utf8")) as { genes: { locusTag?: string }[] };
  return new Set(doc.genes.flatMap((g) => (g.locusTag ? [g.locusTag] : [])));
}

async function main(): Promise<number> {
  const map = JSON.parse(readFileSync(join("data", "role-tag-map.json"), "utf8")) as RoleTagMap;
  const ids = tagIdsByName(map);
  const files = readdirSync(join("public", "tags")).sort();
  const canon = canonicalFields();
  let bad = (await checkReplicons(new Set(files.map((f) => f.replace(/\.json$/, ""))))) > 0 ? 1 : 0;
  for (const file of files) {
    const doc = JSON.parse(readFileSync(join("public", "tags", file), "utf8")) as {
      meta: { strainId: string };
      tags: Record<string, string[]>;
    };
    const strainId = doc.meta.strainId;
    const index = new Map<string, Set<string>>();
    for (const [id, loci] of Object.entries(doc.tags))
      for (const l of loci) index.set(l, (index.get(l) ?? new Set()).add(id));
    const mismatches: string[] = [];
    // 保存先のタグ: role_tags と role_tags_go(GO の穴埋め)の和(Q-24・Q-29。索引と同じ決まり)
    const rt = await tagField(strainId, "role_tags");
    const go = await tagField(strainId, "role_tags_go");
    const goOnly = [...go.keys()].filter((l) => !rt.has(l));
    if (goOnly.length > 0)
      mismatches.push(
        `role_tags がなく role_tags_go だけある番号 ${goOnly.length} 個(例 ${goOnly.slice(0, 3).join(", ")})`,
      );
    const db = new Map([...rt].map(([l, tags]) => [l, geneTags(map.unknownTag, tags, go.get(l) ?? [])]));
    // 項目ごとに、正本(annotations.json)の値と全遺伝子で同じか
    const fieldsCanon = canon.get(strainId);
    for (const d of [
      ...fieldDiffs("role_tags", rt, fieldsCanon?.get("role_tags")),
      ...fieldDiffs("role_tags_go", go, fieldsCanon?.get("role_tags_go")),
    ])
      mismatches.push(d);
    const skip = initialLoci(strainId);
    let compared = 0;
    const counts = new Map<string, [number, number]>();
    for (const [locus, mine] of index) {
      if (skip.has(locus)) continue;
      compared++;
      const names = db.get(locus);
      const theirs = new Set((names && names.length > 0 ? names : [map.unknownTag]).map((n) => ids.get(n) ?? `?${n}`));
      for (const t of mine) counts.set(t, [(counts.get(t)?.[0] ?? 0) + 1, counts.get(t)?.[1] ?? 0]);
      for (const t of theirs) counts.set(t, [counts.get(t)?.[0] ?? 0, (counts.get(t)?.[1] ?? 0) + 1]);
      const same = mine.size === theirs.size && [...mine].every((t) => theirs.has(t));
      if (!same) mismatches.push(`${locus}: 索引 ${[...mine].join(",")} / 保存先 ${[...theirs].join(",")}`);
    }
    // 保存先にあって、索引(地図に出る遺伝子)にない番号
    const extra = [...db.keys()].filter((l) => !index.has(l));
    const countDiff = [...counts].filter(([, [a, b]]) => a !== b).map(([t, [a, b]]) => `${t} 索引 ${a} / 保存先 ${b}`);
    const ok = mismatches.length === 0 && extra.length === 0 && countDiff.length === 0;
    if (!ok) bad++;
    console.log(
      `${ok ? "OK  " : "NG  "}${strainId}: ${compared} 遺伝子を比べた(初期データ ${skip.size} 個は手書きのタグなので除く)。` +
        `保存先の role_tags ${rt.size} 行・role_tags_go ${go.size} 行(正本と項目ごとに照合)。タグごとの件数 ${counts.size} 種が${countDiff.length === 0 ? "すべて一致" : "食い違う"}`,
    );
    for (const m of [...mismatches.slice(0, 10), ...countDiff.slice(0, 10)]) console.log(`    ${m}`);
    if (extra.length > 0)
      console.log(`    保存先だけにある番号 ${extra.length} 個(例 ${extra.slice(0, 5).join(", ")})`);
  }
  return bad === 0 ? 0 : 1;
}

main().then(
  (code) => process.exit(code),
  (e: unknown) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  },
);
