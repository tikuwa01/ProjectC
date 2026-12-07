import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkDist, MARKERS } from "../scripts/check-dist.js";
import { isDemoBranch } from "../scripts/lib/demo.js";
import { formatNeighbors } from "../scripts/lib/neighbors.js";
import type { GeneratedGene } from "../scripts/lib/verify.js";

const gene = (locusTag: string, start: number, extra: Partial<GeneratedGene> = {}): GeneratedGene => ({
  locusTag,
  symbol: null,
  synonyms: [],
  start,
  end: start + 99,
  strand: "+",
  pseudo: false,
  product: "secret product",
  proteinId: "NP_1",
  uniprotId: "P00001",
  uniprotCheck: "verified",
  positionCheck: "verified",
  checkNotes: ["note"],
  ...extra,
});
const META = { accession: "NC_000913.3", length: 4641652, source: "NC_000913.3 / 2026-12-03" };

async function makeDist(files: Record<string, string>): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "dist-"));
  for (const [name, content] of Object.entries(files)) {
    await mkdir(join(dir, name, ".."), { recursive: true });
    await writeFile(join(dir, name), content);
  }
  return dir;
}

describe("checkDist", () => {
  it("問題のない配信ファイルは通る", async () => {
    const dir = await makeDist({ "index.html": "<html></html>", "assets/app.js": 'const g={"locusTag":"b0344"}' });
    expect(await checkDist(dir)).toEqual([]);
  });

  it("全遺伝子ファイルが混ざると見つける(ファイル名・中身)", async () => {
    const dir = await makeDist({
      "assets/NC_000913.3.genes-abc.json": "{}",
      "assets/app.js": 'x={"locusTag":"b0001"}',
    });
    const labels = (await checkDist(dir)).map((f) => f.label);
    expect(labels).toContain("全遺伝子ファイル(ファイル名)");
    expect(labels).toContain("全遺伝子ファイルの中身(b0001)");
  });

  it("テスト専用の架空データが混ざると見つける", async () => {
    const dir = await makeDist({ "assets/app.js": 'id:"test-fictional-plasmid-strain"' });
    expect((await checkDist(dir)).map((f) => f.label)).toEqual(["テスト専用の架空データ"]);
  });

  it("架空の10株(P5-1)の id が混ざっても見つける", async () => {
    const dir = await makeDist({ "assets/app.js": 'id:"test-fictional-s06"' });
    expect((await checkDist(dir)).map((f) => f.label)).toEqual(["テスト専用の架空データ"]);
  });

  it("周辺の遺伝子の軽いファイルは、b0001 を含んでも通る", async () => {
    const dir = await makeDist({ "neighbors/NC_000913.3.json": formatNeighbors(META, [gene("b0001", 190)]) });
    expect(await checkDist(dir)).toEqual([]);
  });

  it("周辺の遺伝子のファイルに許していない項目があると見つける", async () => {
    const bad = JSON.stringify({ meta: {}, genes: [{ locusTag: "b0001", product: "x" }] });
    const dir = await makeDist({ "neighbors/NC_000913.3.json": bad });
    expect((await checkDist(dir)).map((f) => f.label)).toEqual(["周辺の遺伝子のファイルに、許していない項目がある"]);
  });

  it("neighbors/ の外にある b0001 は今までどおり見つける", async () => {
    const dir = await makeDist({ "assets/neighbors.js": formatNeighbors(META, [gene("b0001", 190)]) });
    expect((await checkDist(dir)).map((f) => f.label)).toEqual(["全遺伝子ファイルの中身(b0001)"]);
  });

  // Q-18: 株によらず効くこと(DESIGN.md 7.10)
  it("PCC 6803 の全遺伝子ファイルが混ざると見つける(ファイル名・sourceSha256・初期にない番号)", async () => {
    const dir = await makeDist({
      "assets/NC_000911.1.genes-xyz.json": '{"meta":{"sourceSha256":"abc"},"genes":[{"locusTag":"slr0612"}]}',
      "assets/app.js": 'x={"locusTag":"sll5002"}',
    });
    const labels = (await checkDist(dir)).map((f) => f.label);
    expect(labels).toContain("全遺伝子ファイル(ファイル名)");
    expect(labels).toContain("全遺伝子ファイルの中身(sourceSha256)");
    expect(labels).toContain("全遺伝子ファイルの中身(slr0612)");
    expect(labels).toContain("全遺伝子ファイルの中身(sll5002)");
  });

  it("PCC 6803 の初期データ(説明に出てくる番号を含む)と周辺の遺伝子のファイルは通る", async () => {
    const initial = await readFile("data/genes_initial.synechocystis-pcc6803.json", "utf8");
    const nb = await readFile("public/neighbors/NC_000911.1.json", "utf8");
    const dir = await makeDist({ "assets/app.js": initial, "neighbors/NC_000911.1.json": nb });
    expect(await checkDist(dir)).toEqual([]);
  });

  it("照合のメモ(checkNotes)などが入った周辺の遺伝子のファイルは見つける", async () => {
    const bad = JSON.stringify({ meta: {}, genes: [["slr0612", "x", 1, 2, "+", "note"]] });
    const dir = await makeDist({ "neighbors/NC_000911.1.json": bad });
    expect((await checkDist(dir)).map((f) => f.label)).toEqual(["周辺の遺伝子のファイルに、許していない項目がある"]);
  });
});

describe("checkDist: 保存先の秘密のキー(P3 タスク5)", () => {
  const jwt = (payload: object) =>
    ["eyJhbGciOiJIUzI1NiJ9", Buffer.from(JSON.stringify(payload)).toString("base64url"), "sig_x-1"].join(".");

  it("秘密のキー(sb_secret_)が入っていたら止める", async () => {
    const dir = await makeDist({ "assets/app.js": 'const k="sb_secret_AbCdEf0123456789_xyz"' });
    expect((await checkDist(dir)).map((f) => f.label)).toContain("Supabase の秘密のキー(sb_secret_)");
  });

  it("service_role の JWT が入っていたら止める。anon の JWT と公開用のキーは通る", async () => {
    const bad = await makeDist({ "assets/app.js": `const k="${jwt({ role: "service_role" })}"` });
    expect((await checkDist(bad)).map((f) => f.label)).toContain("Supabase の管理用のキー(service_role の JWT)");
    const ok = await makeDist({
      "assets/app.js": `const a="${jwt({ role: "anon" })}";const p="sb_publishable_abc";s.startsWith("sb_secret_")`,
    });
    expect(await checkDist(ok)).toEqual([]);
  });
});

describe("checkDist: 全遺伝子の詳細(タスク5.5a)", () => {
  it("annotations.json の原文・要約が配るファイルに混ざっていたら止める", async () => {
    const doc = JSON.parse(await readFile("data/annotations/pilot-5.5a/annotations.json", "utf8")) as {
      genes: { fields: { field: string; value: unknown }[] }[];
    };
    const fields = doc.genes.flatMap((g) => g.fields);
    const fn = fields.find((f) => f.field === "function_en")?.value as string;
    const ja = fields.find((f) => f.field === "summary_ja")?.value as string;
    const labels = async (content: string) =>
      (await checkDist(await makeDist({ "assets/app.js": content }))).map((f) => f.label);
    expect(await labels(`const t=${JSON.stringify(fn)}`)).toContain("全遺伝子の詳細の原文(pilot-5.5a)");
    expect(await labels(`const t=${JSON.stringify(ja)}`)).toContain("全遺伝子の詳細の要約(pilot-5.5a)");
  });
});

describe("架空の10株のデモ(ブランチのプレビューだけ。P5-1 の確認用・一時的)", () => {
  it("isDemoBranch: claude/ で始まるブランチだけ", () => {
    expect(isDemoBranch("claude/pensive-ritchie-1a59go")).toBe(true);
    for (const b of ["main", "", "local", "feature/x", "Claude/x", undefined]) expect(isDemoBranch(b)).toBe(false);
  });

  it("入れないビルド(main・手元): デモの部品のファイルと入口の文字があれば止める", async () => {
    const dir = await makeDist({
      "assets/many-strains-app-AbC12.js": "x",
      "assets/index-1.js": 'if(/demo=many/.test(s))import("./many-strains-app-AbC12.js")',
    });
    const found = await checkDist(dir, MARKERS);
    expect(found.map((f) => f.file).sort()).toEqual(["assets/index-1.js", "assets/many-strains-app-AbC12.js"]);
    expect(new Set(found.map((f) => f.label))).toEqual(new Set(["架空の10株のデモ(ブランチのプレビュー専用)"]));
  });

  it("入れるビルド(claude/…): 架空のデータはデモの部品の中だけに許す", async () => {
    const ok = await makeDist({
      "assets/many-strains-app-AbC12.js": 'id:"test-fictional-s06"',
      "assets/index-1.js": 'if(/demo=many/.test(s))import("./many-strains-app-AbC12.js")',
    });
    expect(await checkDist(ok, MARKERS, { demo: true })).toEqual([]);
    const bad = await makeDist({ "assets/index-1.js": 'id:"test-fictional-s06"' });
    expect((await checkDist(bad, MARKERS, { demo: true })).map((f) => f.label)).toEqual(["テスト専用の架空データ"]);
  });
});
