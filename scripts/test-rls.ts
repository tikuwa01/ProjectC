// 保存先(Supabase)のアクセスルールを、本物のプロジェクトに対して確かめる(docs/DESIGN.md 5.1、P3 タスク5)。
// 使い方: npm run test:rls   (.env の VITE_SUPABASE_URL と VITE_SUPABASE_PUBLISHABLE_KEY を使う)
// 公開用のキー(だれでも持てるキー)で、読めること・隠した行が見えないこと・書けないことを確かめる。
// 書く試みは、どれも失敗するはずのもの。万一成功したら、その行を消せないので報告して止まる。

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// .env がなければ、公開用の値を入れた .env.production を使う
if (existsSync(".env")) process.loadEnvFile(".env");
else if (existsSync(".env.production")) process.loadEnvFile(".env.production");
const url = (process.env.VITE_SUPABASE_URL ?? "").replace(/\/rest\/v1\/?$/, "");
const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "";
if (!url || !key.startsWith("sb_publishable_")) {
  console.error("VITE_SUPABASE_URL と公開用のキー(sb_publishable_…)を .env に入れてください");
  process.exit(1);
}

const headers = { apikey: key, "Content-Type": "application/json", Prefer: "return=representation" };
const rest = (path: string, init: RequestInit = {}) =>
  fetch(`${url}/rest/v1/${path}`, { ...init, headers: { ...headers, ...(init.headers ?? {}) } });

interface Result {
  name: string;
  ok: boolean;
  detail: string;
}
const results: Result[] = [];
const record = (name: string, ok: boolean, detail: string) => results.push({ name, ok, detail });

/** 書く試み: 拒否(401・403)なら合格。成功(2xx)なら不合格 */
async function mustRefuse(name: string, path: string, init: RequestInit) {
  const res = await rest(path, init);
  const body = await res.text();
  record(name, res.status === 401 || res.status === 403, `${res.status} ${body.slice(0, 120)}`);
}

const ROW = {
  strain_id: "ecoli-k12-mg1655",
  replicon_id: "ecoli-k12-mg1655:chr",
  symbol: "rlsTest",
  role_tags: ["輸送"],
};

async function main() {
  // 1. 読める
  for (const table of ["visitor_genes", "visitor_notes", "replicons", "gene_annotations", "gene_annotation_fields"]) {
    const res = await rest(`${table}?select=*&limit=1`);
    record(`${table} を読める`, res.status === 200, `${res.status}`);
  }
  // 1c. 表全体の件数が、コミット済みの全バッチ(data/annotations/*/annotations.json)の合計と同じ。
  // 5.5b・株ごとの SQL の部品の manifest の最後の期待件数は、その時点の合計なので、最後に流した部品の manifest とも一致する
  // (以前は full-5.5b の manifest だけを見ていたため、株を足すと古い件数と比べていた。P5-2、2026-12-08)
  {
    const dir = join("data", "annotations");
    let wantGenes = 0;
    let wantFields = 0;
    for (const batch of existsSync(dir) ? readdirSync(dir) : []) {
      const file = join(dir, batch, "annotations.json");
      if (!existsSync(file)) continue;
      const doc = JSON.parse(readFileSync(file, "utf8")) as { genes: { fields: unknown[] }[] };
      wantGenes += doc.genes.length;
      for (const g of doc.genes) wantFields += g.fields.length;
    }
    const totalOf = async (table: string) => {
      const res = await rest(`${table}?select=locus_tag`, { headers: { Prefer: "count=exact", Range: "0-0" } });
      return Number(res.headers.get("content-range")?.split("/")[1] ?? "NaN");
    };
    const genes = await totalOf("gene_annotations");
    const fields = await totalOf("gene_annotation_fields");
    record(
      `表全体の件数がコミット済みの全バッチの合計と同じ(遺伝子 ${wantGenes}、項目 ${wantFields})`,
      genes === wantGenes && fields === wantFields,
      `遺伝子 ${genes}、項目 ${fields}`,
    );
  }
  // 1b. 入れた全遺伝子の詳細が、公開用のキーで実際に読める(読むルールがないと、エラーなしで0行になるため)
  const dir = join("data", "annotations");
  for (const batch of existsSync(dir) ? readdirSync(dir).sort() : []) {
    const file = join(dir, batch, "annotations.json");
    if (!existsSync(file)) continue;
    const doc = JSON.parse(readFileSync(file, "utf8")) as {
      genes: { strainId: string; locusTag: string; fields: unknown[] }[];
    };
    const count = await rest(`gene_annotations?select=locus_tag&batch_id=eq.${encodeURIComponent(batch)}`, {
      headers: { Prefer: "count=exact", Range: "0-0" },
    });
    const total = Number(count.headers.get("content-range")?.split("/")[1] ?? "NaN");
    record(
      `バッチ ${batch} の遺伝子 ${doc.genes.length} 件が読める`,
      total === doc.genes.length,
      `${count.status} ${total}`,
    );
    const g = doc.genes[0];
    if (g) {
      const res = await rest(
        `gene_annotation_fields?select=field&strain_id=eq.${encodeURIComponent(g.strainId)}&locus_tag=eq.${encodeURIComponent(g.locusTag)}`,
      );
      const rows = res.status === 200 ? ((await res.json()) as unknown[]) : [];
      record(
        `バッチ ${batch} の ${g.locusTag} の項目 ${g.fields.length} 件が読める`,
        rows.length === g.fields.length,
        `${res.status} ${rows.length}`,
      );
    }
  }
  // 2. 隠した行は見えない
  const hidden = await rest("visitor_genes?select=id&hidden=eq.true");
  const hiddenRows = hidden.status === 200 ? ((await hidden.json()) as unknown[]) : null;
  record("隠した行(hidden = true)は見えない", hiddenRows !== null && hiddenRows.length === 0, `${hidden.status}`);
  const hiddenNotes = await rest("visitor_notes?select=id&hidden=eq.true");
  const hiddenNoteRows = hiddenNotes.status === 200 ? ((await hiddenNotes.json()) as unknown[]) : null;
  record(
    "隠した補足(hidden = true)は見えない",
    hiddenNoteRows !== null && hiddenNoteRows.length === 0,
    `${hiddenNotes.status}`,
  );
  // 補足の宛先に訪問者の遺伝子の列がある(Q-54。古い版の SQL のままなら 400)
  const vgCol = await rest("visitor_notes?select=visitor_gene_id&limit=1");
  record("補足に訪問者の遺伝子の宛先(visitor_gene_id)の列がある", vgCol.status === 200, `${vgCol.status}`);
  // 3. 書けない(追加・編集・削除)
  await mustRefuse("visitor_genes に追加できない", "visitor_genes", { method: "POST", body: JSON.stringify(ROW) });
  await mustRefuse("visitor_genes を隠す印ごと追加できない", "visitor_genes", {
    method: "POST",
    body: JSON.stringify({ ...ROW, hidden: false, id: "00000000-0000-4000-8000-000000000000" }),
  });
  await mustRefuse("visitor_genes を編集できない", "visitor_genes?symbol=neq.__none__", {
    method: "PATCH",
    body: JSON.stringify({ hidden: true }),
  });
  await mustRefuse("visitor_genes を削除できない", "visitor_genes?symbol=neq.__none__", { method: "DELETE" });
  await mustRefuse("replicons を変えられない", "replicons?strain_id=neq.__none__", {
    method: "PATCH",
    body: JSON.stringify({ length: 1 }),
  });
  await mustRefuse("gene_annotations に追加できない", "gene_annotations", {
    method: "POST",
    body: JSON.stringify({
      strain_id: "ecoli-k12-mg1655",
      locus_tag: "b0001",
      replicon_id: "ecoli-k12-mg1655:chr",
      batch_id: "rls",
    }),
  });
  await mustRefuse("gene_annotation_fields を削除できない", "gene_annotation_fields?field=neq.__none__", {
    method: "DELETE",
  });

  await mustRefuse("visitor_notes に追加できない", "visitor_notes", {
    method: "POST",
    body: JSON.stringify({ strain_id: "ecoli-k12-mg1655", locus_tag: "b0344", note: "rls" }),
  });
  await mustRefuse("visitor_notes を隠せない", "visitor_notes?note=neq.__none__", {
    method: "PATCH",
    body: JSON.stringify({ hidden: true }),
  });
  await mustRefuse("visitor_notes を削除できない", "visitor_notes?note=neq.__none__", { method: "DELETE" });
  // 4. 書く関数(タスク6-1、DESIGN.md 5.3)は、合言葉が違えば何もしない。合言葉の作り直しや回数の記録は外から呼べない
  const rpc = async (fn: string, body: unknown) => {
    const res = await rest(`rpc/${fn}`, { method: "POST", body: JSON.stringify(body) });
    return { status: res.status, body: await res.text() };
  };
  const ip = "0".repeat(64);
  const wrongGene = await rpc("submit_visitor_gene", { p_token: "rls-wrong", p_ip_hash: ip, p_gene: ROW });
  record(
    "合言葉が違うと遺伝子を追加できない",
    wrongGene.status === 200 && /"code"\s*:\s*"token"/.test(wrongGene.body),
    `${wrongGene.status} ${wrongGene.body.slice(0, 120)}`,
  );
  const wrongNote = await rpc("submit_visitor_note", {
    p_token: "rls-wrong",
    p_ip_hash: ip,
    p_note: { strain_id: "ecoli-k12-mg1655", locus_tag: "b0344", note: "rls" },
  });
  record(
    "合言葉が違うと補足を追加できない",
    wrongNote.status === 200 && /"code"\s*:\s*"token"/.test(wrongNote.body),
    `${wrongNote.status} ${wrongNote.body.slice(0, 120)}`,
  );
  const status = await rpc("submit_status", { p_token: "rls-wrong" });
  record(
    "受付の様子は、合言葉が違えば token_ok: false だけ",
    status.status === 200 && /"token_ok"\s*:\s*false/.test(status.body) && !status.body.includes("site_full"),
    `${status.status} ${status.body.slice(0, 120)}`,
  );
  for (const fn of ["issue_submit_token", "limit_code", "token_ok"]) {
    const r = await rpc(fn, {});
    record(`${fn} は外から呼べない`, r.status >= 400, `${r.status}`);
  }

  for (const r of results) console.log(`${r.ok ? "○" : "×"} ${r.name}(${r.detail})`);
  const failed = results.filter((r) => !r.ok);
  console.log(failed.length === 0 ? "すべて合格" : `不合格 ${failed.length} 件`);
  return failed.length === 0 ? 0 : 1;
}

main().then(
  (code) => process.exit(code),
  (e: unknown) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  },
);
