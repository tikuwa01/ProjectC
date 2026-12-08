// 役割タグの対応表の GO(Q-24・Q-29。DESIGN.md 7.11)。
//   npm run role-tag-go -- --fetch   UniProt のキーワードの項目にある GO を取り直して data/keyword-go.json に書く(1秒1回)
//   npm run role-tag-go              data/keyword-go.json と goExcluded・goManual から、各タグの go を作って role-tag-map.json に書く
//   npm run role-tag-go -- --check   書いてある go が作り直した結果と同じか、goManual の GO の名前が UniProt の GO の名前と同じかを確かめる
// 個人の情報は送らない(一般的なツール名だけを名乗る)。

import { readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { RateLimiter, fetchText } from "./lib/http.js";
import { resolveTagGo, validateRoleTagMap, type KeywordGoDoc, type RoleTagMap } from "./lib/annotations.js";

const MAP = join("data", "role-tag-map.json");
const KW_GO = join("data", "keyword-go.json");
const SOURCE = "https://rest.uniprot.org/keywords/<番号>?fields=name,gene_ontologies";

const json = (v: unknown) => JSON.stringify(v, null, 2) + "\n";
const readJson = async <T>(p: string) => JSON.parse(await readFile(p, "utf8")) as T;

async function fetchKeywordGo(map: RoleTagMap): Promise<KeywordGoDoc> {
  const ids = [...new Set(map.tags.flatMap((t) => t.keywords))].sort();
  const limiter = new RateLimiter(1000);
  const keywords: KeywordGoDoc["keywords"] = {};
  const releases = new Set<string>();
  for (const id of ids) {
    await limiter.wait();
    const res = await fetchText(`https://rest.uniprot.org/keywords/${id}?fields=name,gene_ontologies`);
    const doc = JSON.parse(res.body) as {
      keyword?: { id?: string; name?: string };
      geneOntologies?: { goId: string; name: string }[];
    };
    if (doc.keyword?.id !== id || !doc.keyword.name) throw new Error(`${id}: 返ってきた項目が違います`);
    keywords[id] = {
      name: doc.keyword.name,
      go: (doc.geneOntologies ?? []).map((g) => ({ id: g.goId, name: g.name })),
    };
    const rel = res.headers.get("x-uniprot-release");
    if (rel) releases.add(rel);
    process.stdout.write(".");
  }
  process.stdout.write("\n");
  return {
    note: "UniProt のキーワードの項目にある GO(UniProt が同じ意味とした GO。B1)。npm run role-tag-go -- --fetch が作る。手で直さない(DESIGN.md 7.11)",
    source: SOURCE,
    release: releases.size === 1 ? [...releases][0]! : releases.size === 0 ? null : [...releases].sort().join(","),
    retrievedAt: new Date().toISOString().replace(/\.\d+Z$/, "Z"),
    keywords,
  };
}

/** annotations.json に出てくる GO の番号 → 名前(UniProt の go_ids の term から「F:」などを外したもの) */
async function goNamesInAnnotations(): Promise<Map<string, string>> {
  const dir = join("data", "annotations");
  const out = new Map<string, string>();
  for (const b of await readdir(dir)) {
    let doc: { genes: { fields: { field: string; value: unknown }[] }[] };
    try {
      doc = await readJson(join(dir, b, "annotations.json"));
    } catch {
      continue;
    }
    for (const g of doc.genes)
      for (const f of g.fields)
        if (f.field === "go_ids" && Array.isArray(f.value))
          for (const t of f.value as { id: string; term: string }[]) out.set(t.id, t.term.replace(/^[CFP]:/, ""));
  }
  return out;
}

async function main() {
  const { values } = parseArgs({ options: { fetch: { type: "boolean" }, check: { type: "boolean" } } });
  const map = await readJson<RoleTagMap>(MAP);
  const errors = validateRoleTagMap(map);
  if (errors.length > 0) throw new Error(`対応表: ${errors.join("、")}`);
  if (values.fetch) {
    const doc = await fetchKeywordGo(map);
    await writeFile(KW_GO, json(doc));
    const n = Object.values(doc.keywords).reduce((s, k) => s + k.go.length, 0);
    console.log(`${KW_GO}: キーワード ${Object.keys(doc.keywords).length}、GO の組 ${n}(UniProt ${doc.release})`);
    return;
  }
  const kwGo = await readJson<KeywordGoDoc>(KW_GO);
  const resolved = resolveTagGo(map, kwGo);
  const problems: string[] = [];
  // goManual の名前は、UniProt の注釈に出てくる GO の名前と同じであること(番号の打ち間違いを防ぐ)
  const names = await goNamesInAnnotations();
  for (const t of map.tags)
    for (const g of t.goManual ?? []) {
      const seen = names.get(g.go);
      if (seen !== g.name)
        problems.push(`${t.tag}: ${g.go} の名前が違います(表 ${g.name} / UniProt ${seen ?? "なし"})`);
    }
  if (values.check) {
    for (const t of map.tags)
      if (JSON.stringify(t.go) !== JSON.stringify(resolved.get(t.tag)))
        problems.push(`${t.tag}: go が作り直した結果と違います(npm run role-tag-go)`);
    if (problems.length > 0) throw new Error(problems.join("\n"));
    console.log("対応表の GO は作り直した結果と同じ");
    return;
  }
  if (problems.length > 0) throw new Error(problems.join("\n"));
  for (const t of map.tags) t.go = resolved.get(t.tag)!;
  await writeFile(MAP, json(map));
  const n = map.tags.reduce((s, t) => s + t.go.length, 0);
  console.log(`${MAP}: 各タグの go を書いた(GO とタグの組 ${n})`);
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
