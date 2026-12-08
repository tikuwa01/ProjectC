// 保存先の replicons の行(supabase/migrations の insert)が、strains.json の DNA 分子を漏れなく持つかを確かめる。
// gene_annotations と visitor_genes は replicons を参照するので、行がないと SQL の部品が外部キーで止まる
// (P5-2、2026-12-08 に枯草菌 168 で起きた)。株を足したら migration を足す(docs/ADDING_STRAINS.md)。

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const DIR = join("supabase", "migrations");

/** migration の replicons への insert から (株, DNA 分子) → 長さ を読む(後のファイルが上書き) */
function repliconRows(sqls: string[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const sql of sqls) {
    for (const m of sql.matchAll(/insert\s+into\s+public\.replicons\s*\([^)]*\)\s*values([\s\S]*?);/gi)) {
      for (const t of m[1]!.matchAll(/\(\s*'([^']+)'\s*,\s*'([^']+)'\s*,\s*(\d+)\s*\)/g))
        out.set(`${t[1]}|${t[2]}`, Number(t[3]));
    }
  }
  return out;
}

const sqls = readdirSync(DIR)
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .map((f) => readFileSync(join(DIR, f), "utf8"));
const strains = JSON.parse(readFileSync("data/strains.json", "utf8")) as {
  strains: { id: string; replicons: { id: string; length: number | null; present: boolean }[] }[];
};

describe("replicons の migration", () => {
  const rows = repliconRows(sqls);

  it("strains.json の present な DNA 分子がすべて、同じ長さで入っている", () => {
    const want = strains.strains.flatMap((s) =>
      s.replicons.filter((r) => r.present).map((r) => [`${s.id}|${r.id}`, r.length] as const),
    );
    expect(want.length).toBeGreaterThan(0);
    for (const [k, len] of want) expect(rows.get(k), k).toBe(len);
  });

  it("present でない枠(プラスミドなし)は行を作らない", () => {
    for (const s of strains.strains)
      for (const r of s.replicons.filter((x) => !x.present)) expect(rows.has(`${s.id}|${r.id}`), r.id).toBe(false);
  });

  it("読み取りは insert の値の組を拾う(後のファイルが上書き)", () => {
    const got = repliconRows([
      "insert into public.replicons (strain_id, replicon_id, length) values\n  ('a', 'a:chr', 10),\n  ('a', 'a:p1', 2)\non conflict do nothing;",
      "insert into public.replicons (strain_id, replicon_id, length) values ('a', 'a:chr', 11) on conflict (strain_id, replicon_id) do update set length = excluded.length;",
    ]);
    expect([...got]).toEqual([
      ["a|a:chr", 11],
      ["a|a:p1", 2],
    ]);
  });
});
