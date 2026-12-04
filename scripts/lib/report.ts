// 報告書(data/generated/<accession>.report.md)を作る。

import type { CuratedResult } from "./curated.js";
import type { NcbiSummary } from "./ncbi.js";
import type { VerifiedGene } from "./verify.js";

export interface ReportInput {
  summary: NcbiSummary;
  retrievedAt: string;
  sha256: string;
  uniprotRelease: string;
  verified: VerifiedGene[];
  parseWarnings: string[];
  curated: { path: string; result: CuratedResult } | null;
  /** 遺伝子の番号の呼び名(既定は「b番号」) */
  locusTagLabel?: string;
}

export function buildReport(r: ReportInput): string {
  const count = (s: VerifiedGene["status"]) => r.verified.filter((v) => v.status === s).length;
  const failed = r.verified.filter((v) => v.status === "failed");
  const mismatched = r.verified.filter((v) => v.nameMismatch);
  const pseudo = r.verified.filter((v) => v.gene.pseudo).length;
  const segmented = r.verified.filter((v) => v.gene.segments).length;
  const wrapping = r.verified.filter((v) => v.gene.start > v.gene.end).length;
  const partial = r.verified.filter((v) => v.gene.partial).length;

  const out: string[] = [];
  out.push(`# 取得報告: ${r.summary.accession}`);
  out.push("");
  out.push("> scripts/fetch-genes.ts が作るファイル。手で直さない。");
  out.push("");
  out.push("## 取得元");
  out.push(`- 表題: ${r.summary.title}`);
  out.push(
    `- 長さ: ${r.summary.length.toLocaleString("en-US")} bp(${r.summary.circular ? "環状" : "線状"}、${r.summary.kind || "種類不明"})`,
  );
  out.push(`- NCBI の更新日: ${r.summary.updateDate}`);
  out.push(`- 取得日時: ${r.retrievedAt}`);
  out.push(`- GenBank ファイルの SHA-256: \`${r.sha256}\``);
  out.push(`- UniProt の版: ${r.uniprotRelease}`);
  out.push("");
  out.push("## まとめ");
  out.push("| 項目 | 件数 |");
  out.push("|---|---|");
  out.push(`| 遺伝子(gene) | ${r.verified.length} |`);
  out.push(`| UniProt と照合済み(verified) | ${count("verified")} |`);
  out.push(`| UniProt の対応なし(RNA 遺伝子など) | ${count("no-uniprot")} |`);
  out.push(`| 照合に失敗 | ${failed.length} |`);
  out.push(`| 遺伝子名が UniProt と違う(注意だけ) | ${mismatched.length} |`);
  out.push(`| 偽遺伝子(pseudo) | ${pseudo} |`);
  out.push(`| 区切りのある位置(join) | ${segmented} |`);
  out.push(`| 原点(座標1)をまたぐ | ${wrapping} |`);
  out.push(`| 端が不完全(partial) | ${partial} |`);
  out.push("");

  if (r.curated) out.push(...curatedSection(r.curated, r.locusTagLabel ?? "b番号"));

  out.push("## 照合に失敗した遺伝子(全遺伝子)");
  if (failed.length === 0) out.push("なし");
  for (const v of failed) {
    out.push(`- ${v.gene.locusTag} ${v.gene.symbol ?? ""}: ${escape(v.gene.checkNotes.join(" / "))}`);
  }
  out.push("");
  out.push(`## 遺伝子名が UniProt と違う遺伝子(注意だけ。照合は ${r.locusTagLabel ?? "b番号"}で行う)`);
  if (mismatched.length === 0) out.push("なし");
  for (const v of mismatched) {
    out.push(
      `- ${v.gene.locusTag} ${v.gene.symbol ?? ""}: ${escape(v.gene.checkNotes.filter((n) => n.startsWith("(d)")).join(" / "))}`,
    );
  }
  out.push("");
  if (r.parseWarnings.length > 0) {
    out.push("## 読み取りの注意");
    for (const w of r.parseWarnings) out.push(`- ${escape(w)}`);
    out.push("");
  }
  return out.join("\n");
}

/** 人が書いたデータの節 */
export function curatedSection(curated: { path: string; result: CuratedResult }, label: string): string[] {
  const out: string[] = [];
  const c = curated.result;
  out.push(`## 人が書いたデータ(${curated.path})`);
  out.push(`- 結びつけた遺伝子: ${c.matched.length} / ${c.doc.genes.length}`);
  out.push(`- 失敗: ${c.failures.length} 件`);
  out.push("");
  out.push(`| 遺伝子名 | ${label} | 位置 | 鎖 | UniProt | UniProt 照合 | メモ |`);
  out.push("|---|---|---|---|---|---|---|");
  for (const m of c.matched) {
    const g = m.gene;
    out.push(
      `| ${m.symbol} | ${g.locusTag} | ${g.start}..${g.end} | ${g.strand} | ${g.uniprotId ?? "なし"} | ${g.uniprotCheck} | ${escape(g.checkNotes.join(" / "))} |`,
    );
  }
  out.push("");
  if (c.failures.length > 0) {
    out.push("### 失敗(人の判断が必要)");
    for (const f of c.failures) out.push(`- ${escape(f)}`);
    out.push("");
  }
  if (c.notes.length > 0) {
    out.push("### 注意");
    for (const n of c.notes) out.push(`- ${escape(n)}`);
    out.push("");
  }
  return out;
}

/** DNA 分子が複数の株の報告書(DESIGN.md 7.10)。人のデータの節と、DNA 分子ごとの節 */
export function buildStrainReport(
  title: string,
  parts: ReportInput[],
  curated: { path: string; result: CuratedResult } | null,
  label: string,
): string {
  const out: string[] = [`# 取得報告: ${title}`, "", "> scripts/fetch-genes.ts が作るファイル。手で直さない。", ""];
  if (curated) out.push(...curatedSection(curated, label));
  for (const p of parts) {
    const body = buildReport({ ...p, curated: null, locusTagLabel: label })
      .split("\n")
      .filter((l) => !l.startsWith("> scripts/"))
      .map((l) => (l.startsWith("#") ? "#" + l : l));
    out.push(...body);
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n");
}

function escape(s: string): string {
  return s.replace(/\|/g, "\\|");
}
