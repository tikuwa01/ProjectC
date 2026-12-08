import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { checkDist } from "../scripts/check-dist.js";
import type { RoleTagMap } from "../scripts/lib/annotations.js";
import { buildTagIndex, formatTagIndex, tagIndexProblem } from "../scripts/lib/tagIndex.js";
import { buildAll } from "../scripts/tag-index.js";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const MAP: RoleTagMap = {
  version: "v1",
  approved: "d",
  unknownTag: "未分類",
  unknownTagId: "unclassified",
  tags: [
    { id: "dna-replication", tag: "DNA複製", keywords: ["KW-0235"], go: [] },
    { id: "transport", tag: "輸送", keywords: ["KW-0813"], go: [] },
  ],
};

describe("buildTagIndex(タグの索引。P5-1b)", () => {
  const doc = buildTagIndex({
    strainId: "s",
    map: MAP,
    locusTags: ["g1", "g2", "g3", "g4"],
    initial: new Map([["g1", ["輸送"]]]),
    annotations: new Map([
      ["g1", ["DNA複製"]],
      ["g2", ["DNA複製", "輸送"]],
      ["g3", ["未分類"]],
    ]),
    sources: [],
  });
  it("初期データは手書きのタグ、ほかは詳細の role_tags、どちらもなければ未分類。並びは表の順・未分類は最後", () => {
    expect(doc.tags).toEqual({ "dna-replication": ["g2"], transport: ["g1", "g2"], unclassified: ["g3", "g4"] });
    expect(Object.keys(doc.tags)).toEqual(["dna-replication", "transport", "unclassified"]);
  });
  it("対応表にないタグはエラー", () => {
    expect(() =>
      buildTagIndex({
        strainId: "s",
        map: MAP,
        locusTags: ["g1"],
        initial: new Map(),
        annotations: new Map([["g1", ["謎"]]]),
        sources: [],
      }),
    ).toThrow("対応表にないタグです: 謎");
  });
  it("書き出した形は配信してよい形", () => {
    expect(tagIndexProblem(formatTagIndex(doc))).toBeNull();
    expect(tagIndexProblem(JSON.stringify({ meta: {}, tags: { transport: ["b0001"] }, extra: 1 }))).not.toBeNull();
    expect(tagIndexProblem(JSON.stringify({ meta: { summary: "x" }, tags: {} }))).toContain("meta");
    expect(tagIndexProblem(JSON.stringify({ meta: {}, tags: { Transport: ["b0001"] } }))).toContain("ID の形");
    expect(tagIndexProblem(JSON.stringify({ meta: {}, tags: { transport: [{ locusTag: "b0001" }] } }))).not.toBeNull();
  });
});

describe("コミット済みの索引(public/tags)", () => {
  it("材料(全遺伝子の詳細・初期データ・周辺の遺伝子)から作り直した結果と、1文字も違わない", async () => {
    const built = await buildAll();
    expect([...built.keys()].sort()).toEqual([
      "bsubtilis-168",
      "ecoli-k12-mg1655",
      "saureus-nctc8325",
      "synechococcus-pcc7942",
      "synechocystis-pcc6803",
    ]);
    for (const [id, text] of built) expect(await readFile(`public/tags/${id}.json`, "utf8"), id).toBe(text);
  });

  it("地図に出る遺伝子は、どれも1つ以上のタグ(未分類を含む)に入っている", async () => {
    for (const [id, acc] of [
      ["ecoli-k12-mg1655", ["NC_000913.3"]],
      ["synechocystis-pcc6803", ["NC_000911.1", "NC_005229.1", "NC_005230.1", "NC_005231.1", "NC_005232.1"]],
      ["synechococcus-pcc7942", ["NC_007604.1", "NC_007595.1"]],
    ] as const) {
      const tags = (JSON.parse(await readFile(`public/tags/${id}.json`, "utf8")) as { tags: Record<string, string[]> })
        .tags;
      const tagged = new Set(Object.values(tags).flat());
      for (const a of acc) {
        const rows = (JSON.parse(await readFile(`public/neighbors/${a}.json`, "utf8")) as { genes: [string][] }).genes;
        const missing = rows.map((r) => r[0]).filter((l) => !tagged.has(l));
        expect(missing, `${id} ${a}`).toEqual([]);
      }
    }
  });

  it("初期データの遺伝子は、詳細パネルと同じ手書きのタグで入っている(例: lacZ b0344 はラクトース分解)", async () => {
    const tags = (
      JSON.parse(await readFile("public/tags/ecoli-k12-mg1655.json", "utf8")) as { tags: Record<string, string[]> }
    ).tags;
    expect(tags["lactose-catabolism"]).toContain("b0344");
  });
});

describe("checkDist: タグの索引(P5-1b)", () => {
  it("索引のファイルは、全遺伝子の番号(b0001 など)を含んでも通る。許していない形は止める", async () => {
    const dir = await mkdtemp(join(tmpdir(), "dist-"));
    await mkdir(join(dir, "tags"), { recursive: true });
    await writeFile(
      join(dir, "tags", "ecoli-k12-mg1655.json"),
      await readFile("public/tags/ecoli-k12-mg1655.json", "utf8"),
    );
    expect(await checkDist(dir)).toEqual([]);
    await writeFile(
      join(dir, "tags", "x.json"),
      JSON.stringify({ meta: {}, tags: { transport: [{ product: "secret" }] } }),
    );
    expect((await checkDist(dir)).map((f) => f.label)).toEqual(["タグの索引のファイルに、許していない項目がある"]);
  });
});
