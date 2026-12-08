import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  asciiTokens,
  buildGeneAnnotation,
  checkSummary,
  mapRoleTags,
  mapGoTags,
  geneTags,
  resolveTagGo,
  type KeywordGoDoc,
  parseDetailEntry,
  selectStratified,
  sharedLoci,
  countQuery,
  stateOf,
  toSqlBundle,
  toSqlRetag,
  TOTALS_QUERY,
  toSqlParts,
  type GeneAnnotation,
  validateRoleTagMap,
  type BuildContext,
  type Candidate,
  type DetailEntry,
  type RoleTagMap,
} from "../scripts/lib/annotations.js";
import { retryAfterMs } from "../scripts/lib/http.js";

const entry = (over: Partial<DetailEntry> = {}): DetailEntry => ({
  accession: "P00001",
  reviewed: true,
  proteinName: "Protein X",
  proteinNameKind: "recommended",
  functionText: "Binds DNA.",
  keywords: [],
  go: [],
  ec: [],
  orderedLocusNames: [],
  ...over,
});

describe("parseDetailEntry(UniProt の応答 → 詳細の項目)", () => {
  it("Swiss-Prot: 推奨名、Function、キーワード、GO、includes の中の EC、Ordered locus names", () => {
    const e = parseDetailEntry({
      primaryAccession: "P00561",
      entryType: "UniProtKB reviewed (Swiss-Prot)",
      proteinDescription: {
        recommendedName: { fullName: { value: "Bifunctional enzyme" } },
        includes: [
          { recommendedName: { fullName: { value: "A" }, ecNumbers: [{ value: "2.7.2.4" }] } },
          { recommendedName: { fullName: { value: "B" }, ecNumbers: [{ value: "1.1.1.3" }, { value: "2.7.2.4" }] } },
        ],
      },
      comments: [
        { commentType: "FUNCTION", texts: [{ value: "First." }, { value: "Second." }] },
        { commentType: "SUBUNIT", texts: [{ value: "Not this." }] },
      ],
      keywords: [{ id: "KW-0028", name: "Amino-acid biosynthesis", category: "Biological process" }],
      uniProtKBCrossReferences: [
        { database: "GO", id: "GO:0004072", properties: [{ key: "GoTerm", value: "F:aspartate kinase activity" }] },
        { database: "PDB", id: "1ABC" },
      ],
      genes: [{ orderedLocusNames: [{ value: "b0002" }, { value: "JW0001" }] }],
    });
    expect(e).toEqual({
      accession: "P00561",
      reviewed: true,
      proteinName: "Bifunctional enzyme",
      proteinNameKind: "recommended",
      functionText: "First. Second.",
      keywords: [{ id: "KW-0028", name: "Amino-acid biosynthesis", category: "Biological process" }],
      go: [{ id: "GO:0004072", term: "F:aspartate kinase activity" }],
      ec: ["2.7.2.4", "1.1.1.3"],
      orderedLocusNames: ["b0002", "JW0001"],
    });
  });

  it("TrEMBL: 登録名を使い、Function がなければ null", () => {
    const e = parseDetailEntry({
      primaryAccession: "Q00001",
      entryType: "UniProtKB unreviewed (TrEMBL)",
      proteinDescription: { submissionNames: [{ fullName: { value: "Slr0001 protein" } }] },
    });
    expect(e.reviewed).toBe(false);
    expect(e.proteinName).toBe("Slr0001 protein");
    expect(e.proteinNameKind).toBe("submitted");
    expect(e.functionText).toBeNull();
    expect(e.ec).toEqual([]);
  });
});

const MAP: RoleTagMap = {
  version: "t",
  approved: "2026-12-06",
  unknownTag: "未分類",
  tags: [
    {
      tag: "転写",
      keywords: ["KW-0804", "KW-0731"],
      go: [],
      suppressedBy: { tag: "転写制御", unlessKeywords: ["KW-0731"] },
    },
    { tag: "転写制御", keywords: ["KW-0805"], go: [] },
    { tag: "DNA複製", keywords: ["KW-0235"], go: ["GO:0006260"] },
    { tag: "輸送", keywords: ["KW-0813"], go: ["GO:0055085"] },
    { tag: "酵素(その他)", keywords: ["KW-0808"], go: ["GO:0016740"], fallback: true },
  ],
};
const kw = (...ids: string[]) => ids.map((id) => ({ id, name: id, category: null }));

const go = (...ids: string[]) => ids.map((id) => ({ id, term: null }));

describe("mapRoleTags(役割タグの対応表。キーワードだけ)", () => {
  it("キーワードの番号がそのまま一致したタグを、表の順に付ける。GO は使わない(Q-24)", () => {
    expect(mapRoleTags(MAP, kw("KW-0235"))).toEqual(["DNA複製"]);
    expect(mapRoleTags(MAP, kw("KW-0813", "KW-0235"))).toEqual(["DNA複製", "輸送"]);
    expect(mapRoleTags(MAP, [])).toEqual(["未分類"]);
  });

  it("転写制御が付いたら、転写は付けない(シグマ因子などがあれば付ける)", () => {
    expect(mapRoleTags(MAP, kw("KW-0804", "KW-0805"))).toEqual(["転写制御"]);
    expect(mapRoleTags(MAP, kw("KW-0804", "KW-0805", "KW-0731"))).toEqual(["転写", "転写制御"]);
    expect(mapRoleTags(MAP, kw("KW-0804"))).toEqual(["転写"]);
  });

  it("(その他)は、ほかが当たらないときだけ。どれも当たらなければ未分類", () => {
    expect(mapRoleTags(MAP, kw("KW-0808", "KW-0235"))).toEqual(["DNA複製"]);
    expect(mapRoleTags(MAP, kw("KW-0808"))).toEqual(["酵素(その他)"]);
    expect(mapRoleTags(MAP, kw("KW-9999"))).toEqual(["未分類"]);
  });
});

describe("mapGoTags(GO の穴埋め。Q-24・Q-29)", () => {
  it("未分類なら GO から付ける(ふつうのタグ、なければ予備のタグ)", () => {
    expect(mapGoTags(MAP, ["未分類"], [], go("GO:0006260", "GO:0016740"))).toEqual(["DNA複製"]);
    expect(mapGoTags(MAP, ["未分類"], [], go("GO:0016740"))).toEqual(["酵素(その他)"]);
    expect(mapGoTags(MAP, ["未分類"], [], go("GO:9999999"))).toEqual([]);
  });

  it("予備のタグだけなら、GO からふつうのタグだけを足す", () => {
    expect(mapGoTags(MAP, ["酵素(その他)"], [], go("GO:0055085", "GO:0016740"))).toEqual(["輸送"]);
    expect(mapGoTags(MAP, ["酵素(その他)"], [], go("GO:0016740"))).toEqual([]);
  });

  it("ふつうのタグがあれば GO は使わない", () => {
    expect(mapGoTags(MAP, ["転写制御"], [], go("GO:0006260"))).toEqual([]);
  });

  it("遺伝子のタグは role_tags(未分類を除く)と role_tags_go の和。空なら未分類", () => {
    expect(geneTags("未分類", ["未分類"], ["DNA複製"])).toEqual(["DNA複製"]);
    expect(geneTags("未分類", ["酵素(その他)"], ["輸送"])).toEqual(["酵素(その他)", "輸送"]);
    expect(geneTags("未分類", ["未分類"], [])).toEqual(["未分類"]);
  });

  it("各タグの go: キーワードの GO から外す組を除き、手で選んだ GO を足す", () => {
    const kwGo: KeywordGoDoc = {
      note: "",
      source: "",
      release: "2026_04",
      retrievedAt: "2026-12-08T00:00:00Z",
      keywords: {
        "KW-0235": { name: "DNA replication", go: [{ id: "GO:0006260", name: "DNA replication" }] },
        "KW-0813": {
          name: "Transport",
          go: [
            { id: "GO:0006810", name: "transport" },
            { id: "GO:0003677", name: "DNA binding" },
          ],
        },
      },
    };
    const map: RoleTagMap = {
      ...MAP,
      goExcluded: [{ go: "GO:0003677", tag: "輸送", reason: "テスト" }],
      tags: [
        { tag: "DNA複製", keywords: ["KW-0235"], go: [] },
        {
          tag: "輸送",
          keywords: ["KW-0813"],
          go: [],
          goManual: [{ go: "GO:0055085", name: "transmembrane transport" }],
        },
      ],
    };
    const r = resolveTagGo(map, kwGo);
    expect(r.get("DNA複製")).toEqual(["GO:0006260"]);
    expect(r.get("輸送")).toEqual(["GO:0006810", "GO:0055085"]);
    expect(() => resolveTagGo({ ...map, tags: [{ tag: "x", keywords: ["KW-0001"], go: [] }] }, kwGo)).toThrow();
  });

  it("表の形を確かめる", () => {
    expect(validateRoleTagMap(MAP)).toEqual([]);
    const bad: RoleTagMap = {
      ...MAP,
      tags: [
        ...MAP.tags,
        { tag: "DNA複製", keywords: ["KW-12"], go: ["GO:1"] },
        { tag: "未分類", keywords: [], go: [], suppressedBy: { tag: "なし", unlessKeywords: [] } },
      ],
    };
    expect(validateRoleTagMap(bad)).toEqual([
      "タグが重複しています: DNA複製",
      "DNA複製: キーワードの形が違います: KW-12",
      "DNA複製: GO の番号の形が違います: GO:1",
      "未分類: 当てる番号がありません",
      "未分類: suppressedBy のタグが一覧にありません: なし",
      "unknownTag(未分類)は一覧に入れません",
    ]);
  });

  it("リポジトリの対応表(data/role-tag-map.json)は形が正しく、承認済みで、未分類を使う", () => {
    const map = JSON.parse(readFileSync("data/role-tag-map.json", "utf8")) as RoleTagMap;
    expect(validateRoleTagMap(map)).toEqual([]);
    // タグの ID(P5-1b): 全部に付いていて、未分類は unclassified
    expect(map.tags.every((t) => typeof t.id === "string")).toBe(true);
    expect(map.unknownTagId).toBe("unclassified");
    // 第2版(Q-24・Q-29、2026-12-08): 新しいタグ3つ、手で選んだ GO 24個、外す組5つ
    expect(map.approved).toBe("2026-12-08");
    expect(map.unknownTag).toBe("未分類");
    // 第3版(Q-31、2026-12-08): 「病原性・毒素」を足し、KW-0777 を細胞壁へ、light-harvesting の名前を直した
    expect(map.version).toBe("2026-12-08-v3");
    expect(map.tags).toHaveLength(50);
    const byId = new Map(map.tags.map((t) => [t.id, t]));
    expect(byId.get("virulence")?.keywords).toEqual(["KW-0843", "KW-0800", "KW-0204", "KW-0354"]);
    expect(byId.get("cell-wall")?.keywords).toContain("KW-0777");
    expect(byId.get("light-harvesting")?.tag).toBe("色素(光捕集など)");
    expect(map.tags.flatMap((t) => t.goManual ?? [])).toHaveLength(24);
    // 第3版で GO:0031640 → 病原性・毒素 を足した(2026-12-08 ユーザー)
    expect(map.goExcluded).toHaveLength(6);
    expect(byId.get("virulence")?.go).toEqual(["GO:0090729"]);
    expect(map.tags.flatMap((t) => t.goManual ?? []).some((g) => g.go === "GO:0006950")).toBe(false);
  });

  it("対応表の go は、data/keyword-go.json と外す組・手で選んだ GO から作り直したものと同じ", () => {
    const map = JSON.parse(readFileSync("data/role-tag-map.json", "utf8")) as RoleTagMap;
    const kwGo = JSON.parse(readFileSync("data/keyword-go.json", "utf8")) as KeywordGoDoc;
    const r = resolveTagGo(map, kwGo);
    for (const t of map.tags) expect(t.go, t.tag).toEqual(r.get(t.tag));
  });
});

describe("validateRoleTagMap: タグの ID(P5-1b)", () => {
  const base = { version: "v", approved: "d", unknownTag: "未分類", unknownTagId: "unclassified" };
  const t = (id: string | undefined, tag: string) => ({ id, tag, keywords: ["KW-0001"], go: [] });
  it("重複・形の違い・付け忘れを見つける", () => {
    expect(validateRoleTagMap({ ...base, tags: [t("a-b", "あ"), t("c", "い")] })).toEqual([]);
    expect(validateRoleTagMap({ ...base, tags: [t("a", "あ"), t("a", "い")] })).toEqual(["ID が重複しています: a"]);
    expect(validateRoleTagMap({ ...base, tags: [t("A_b", "あ")] })).toEqual(["ID の形が違います: A_b"]);
    expect(validateRoleTagMap({ ...base, tags: [t(undefined, "あ")] })).toEqual([
      "ID のないタグがあります(付けるなら全部に付けます)",
    ]);
  });
});

describe("sharedLoci(同じ配列のコピー)", () => {
  it("Ordered locus names のうち、自分以外で、同じ株に実在する番号だけ", () => {
    const e = entry({ orderedLocusNames: ["slr6065", "slr6006", "JW0001", "slr6006"] });
    expect(sharedLoci(e, ["slr6065"], new Set(["slr6065", "slr6006"]))).toEqual(["slr6006"]);
    expect(sharedLoci(entry({ orderedLocusNames: ["b0002", "JW0001"] }), ["b0002"], new Set(["b0002"]))).toEqual([]);
  });
});

describe("checkSummary(要約の確認)", () => {
  it("英字・数字のかたまりは、原文のかたまりとそのまま一致しなければならない", () => {
    expect(asciiTokens("N5-CAIR と 3'-5' と uS4")).toEqual(["N5", "CAIR", "3", "5", "uS4"]);
    expect(checkSummary("23S rRNA に結合する。", "Binds to 23S rRNA.")).toEqual([]);
    // "two" を "2" と書くと、原文の "23S" に部分一致しても通さない
    expect(checkSummary("2つの橋を作る。", "Forms part of two bridges in 23S.")).toEqual(["原文にない語・数字: 2"]);
    expect(checkSummary("ATP アーゼ。", "Has ATPase activity.")).toEqual(["原文にない語・数字: ATP"]);
  });

  it("長さ・文の数・原文がない要約", () => {
    expect(checkSummary("あ。", null)).toEqual(["原文(function_en)がないのに要約がある"]);
    expect(checkSummary("あ。い。う。え。", "x")).toEqual(["文の数が1〜3でない(4)"]);
    expect(checkSummary("あ".repeat(201), "x")[0]).toBe("200字を超える(201字)");
  });
});

const cand = (strainId: string, locusTag: string, status: Candidate["status"], plasmid = false): Candidate => ({
  strainId,
  repliconId: `${strainId}:chr`,
  accession: "NC_X",
  locusTag,
  symbol: null,
  uniprotId: status === "none" ? null : `P${locusTag}`,
  status,
  plasmid,
});

describe("selectStratified(試行の遺伝子を選ぶ)", () => {
  const pool = [
    ...Array.from({ length: 20 }, (_, i) => cand("a", `a${String(i).padStart(2, "0")}`, "swissprot")),
    ...Array.from({ length: 5 }, (_, i) => cand("a", `n${i}`, "none")),
    ...Array.from({ length: 3 }, (_, i) => cand("a", `p${i}`, "trembl", true)),
  ];
  const strata = [
    { name: "SP", strainId: "a", plasmid: false, status: "swissprot" as const, count: 4 },
    { name: "なし", strainId: "a", plasmid: false, status: "none" as const, count: 2 },
    { name: "プラスミド", strainId: "a", plasmid: true, status: null, count: 2 },
  ];

  it("同じ種・同じ候補なら同じ結果(候補の並び順によらない)", () => {
    const a = selectStratified(pool, strata, 42);
    const b = selectStratified([...pool].reverse(), strata, 42);
    expect(a).toEqual(b);
    expect(a.map((x) => x.stratum)).toEqual(["SP", "SP", "SP", "SP", "なし", "なし", "プラスミド", "プラスミド"]);
    expect(new Set(a.map((x) => x.locusTag)).size).toBe(8);
    expect(selectStratified(pool, strata, 43)).not.toEqual(a);
  });

  it("候補が足りなければ止める", () => {
    expect(() => selectStratified(pool, [{ ...strata[2]!, count: 4 }], 1)).toThrow("候補が足りません");
  });

  it("リポジトリの試行の一覧は100件で、初期データを含まない", () => {
    const sample = JSON.parse(readFileSync("data/annotations/pilot-5.5a/sample.json", "utf8")) as {
      genes: { strainId: string; locusTag: string }[];
      excluded: string[];
    };
    expect(sample.genes).toHaveLength(100);
    const ex = new Set(sample.excluded);
    expect(sample.genes.filter((g) => ex.has(`${g.strainId}/${g.locusTag}`))).toEqual([]);
    expect(ex.has("ecoli-k12-mg1655/b0344")).toBe(true);
  });
});

const CTX: BuildContext = {
  uniprotRelease: "2026_04",
  uniprotRetrievedAt: "2026-12-06T00:00:00Z",
  ncbi: { accession: "NC_000913.3", updateDate: "2026-09-02", retrievedAt: "2026-12-03T10:30:57Z" },
  roleTags: MAP,
};

describe("buildGeneAnnotation(項目の組み立て)", () => {
  const sel = { ...cand("s", "b0001", "swissprot"), stratum: "SP", product: "thr operon leader peptide" };

  it("UniProt あり: 写した項目、タグ、要約(derived_from は function_en)", () => {
    const a = buildGeneAnnotation(
      { ...sel, sharedLoci: ["b0002"] },
      entry({ keywords: kw("KW-0235"), ec: ["1.1.1.1"] }),
      { text: "DNA に結合する。" },
      CTX,
    );
    const by = new Map(a.fields.map((f) => [f.field, f]));
    expect([...by.keys()]).toEqual([
      "uniprot_id",
      "uniprot_reviewed",
      "protein_name_en",
      "function_en",
      "keywords",
      "ec",
      "uniprot_shared_loci",
      "product_ncbi",
      "role_tags",
      "summary_ja",
    ]);
    expect(by.get("role_tags")).toMatchObject({ value: ["DNA複製"], sourceDb: "derived", method: "mapped" });
    expect(by.get("summary_ja")).toMatchObject({
      method: "auto_summary",
      derivedFrom: "function_en",
      check: "unchecked",
    });
    expect(by.get("product_ncbi")).toMatchObject({
      sourceDb: "ncbi",
      sourceId: "NC_000913.3",
      sourceRelease: "2026-09-02",
    });
  });

  it("UniProt なし: NCBI の産物名だけ(タグも要約も付けない)", () => {
    const a = buildGeneAnnotation({ ...sel, uniprotId: null, status: "none" }, null, { text: "x。" }, CTX);
    expect(a.fields.map((f) => f.field)).toEqual(["product_ncbi"]);
  });

  it("basic(新しい株): 名前・UniProt・キーワード・GO・タグ。原文と要約は入れない(SPEC.md 7章、P5-2)", () => {
    const a = buildGeneAnnotation(
      sel,
      entry({ keywords: kw("KW-0235") }),
      { text: "DNA に結合する。" },
      {
        ...CTX,
        basic: true,
      },
    );
    expect(a.fields.map((f) => f.field)).toEqual([
      "uniprot_id",
      "uniprot_reviewed",
      "protein_name_en",
      "keywords",
      "product_ncbi",
      "role_tags",
    ]);
    expect(a.fields.find((f) => f.field === "role_tags")!.value).toEqual(["DNA複製"]);
  });

  it("GO の穴埋めが当たれば role_tags のすぐ後に role_tags_go(derived_from は go_ids)", () => {
    const a = buildGeneAnnotation(sel, entry({ keywords: kw("KW-9999"), go: go("GO:0006260") }), null, {
      ...CTX,
      basic: true,
    });
    const names = a.fields.map((f) => f.field);
    expect(names.slice(names.indexOf("role_tags"))).toEqual(["role_tags", "role_tags_go"]);
    expect(a.fields.find((f) => f.field === "role_tags")).toMatchObject({ value: ["未分類"], derivedFrom: "keywords" });
    expect(a.fields.find((f) => f.field === "role_tags_go")).toMatchObject({
      value: ["DNA複製"],
      derivedFrom: "go_ids",
      method: "mapped",
    });
  });

  it("対応表が未承認(null)ならタグを付けない", () => {
    const a = buildGeneAnnotation(sel, entry(), null, { ...CTX, roleTags: null });
    expect(a.fields.some((f) => f.field === "role_tags")).toBe(false);
  });
});

describe("toSqlParts(SQL Editor で流す SQL を分ける)", () => {
  const gene = (locusTag: string, value: string): GeneAnnotation => ({
    strainId: "s",
    repliconId: "s:chr",
    locusTag,
    symbol: null,
    fields: [
      {
        field: "function_en",
        value,
        sourceDb: "uniprot",
        sourceId: "P1",
        sourceRelease: "2026_04",
        retrievedAt: "2026-12-06T00:00:00Z",
        method: "verbatim",
        derivedFrom: null,
        check: "unchecked",
      },
    ],
  });

  it("1つ目は遺伝子の行、2つ目から項目。begin/commit なし、引用符を逃がし、最後に件数を返す", () => {
    const parts = toSqlParts("b-1", [gene("x1", "It's 3'-5'.")]);
    expect(parts).toHaveLength(2);
    const [genes, fields] = parts as [string, string];
    expect(genes).toContain(
      "delete from public.gene_annotations where batch_id = 'b-1' and (strain_id, locus_tag) not in (('s', 'x1'));",
    );
    expect(genes).toContain("('s', 'x1', 's:chr', 'auto', 'b-1')\non conflict (strain_id, locus_tag) do update");
    expect(fields).toContain(
      "delete from public.gene_annotation_fields where (strain_id, locus_tag) in (('s', 'x1'));",
    );
    expect(fields).toContain(`('s', 'x1', 'function_en', '"It''s 3''-5''."'::jsonb, 'uniprot', 'P1', '2026_04'`);
    for (const p of parts) {
      expect(p).not.toMatch(/^(begin|commit);/m);
      expect(p.trimEnd().endsWith(countQuery("b-1"))).toBe(true);
    }
    expect(genes).toContain("ファイル 1 / 2");
  });

  it("大きさの上限で、遺伝子ごとに分ける(1つの遺伝子の項目は1つのファイルに)", () => {
    const genes = Array.from({ length: 30 }, (_, i) => gene(`x${i}`, "a".repeat(900)));
    const parts = toSqlParts("b", genes, 6_000);
    expect(parts.length).toBeGreaterThan(3);
    for (const p of parts) expect(Buffer.byteLength(p)).toBeLessThanOrEqual(6_000);
    const inserted = parts.slice(1).flatMap((p) => [...p.matchAll(/\('s', '(x\d+)', 'function_en'/g)].map((m) => m[1]));
    expect(inserted).toEqual(genes.map((g) => g.locusTag));
  });

  it("空のバッチは、そのバッチの行を消すだけ", () => {
    const parts = toSqlParts("b", []);
    expect(parts).toHaveLength(1);
    expect(parts[0]).not.toContain("insert");
    expect(parts[0]).toContain("delete from public.gene_annotations where batch_id = 'b';");
  });
});

describe("toSqlBundle(いくつものバッチをまとめて流す、5.5b)", () => {
  const gene = (locusTag: string, n: number, size = 300): GeneAnnotation => ({
    strainId: "s",
    repliconId: "s:chr",
    locusTag,
    symbol: null,
    fields: Array.from({ length: n }, (_, i) => ({
      field: `f${i}`,
      value: "a".repeat(size),
      sourceDb: "uniprot" as const,
      sourceId: "P1",
      sourceRelease: "2026_04",
      retrievedAt: "2026-12-06T00:00:00Z",
      method: "verbatim" as const,
      derivedFrom: null,
      check: "unchecked" as const,
    })),
  });
  const b1 = { batchId: "b.01", genes: Array.from({ length: 20 }, (_, i) => gene(`x${i}`, 3)) };
  const b2 = { batchId: "b.02", genes: Array.from({ length: 20 }, (_, i) => gene(`y${i}`, 2)) };

  it("上限以下に詰め、順番を変えない。最後に表全体の件数を返す", () => {
    const files = toSqlBundle([b1, b2], { maxBytes: 12_000, title: "t", before: new Map() });
    expect(files.length).toBeGreaterThan(2);
    for (const f of files) {
      expect(Buffer.byteLength(f.sql)).toBeLessThanOrEqual(12_000);
      expect(f.sql.trimEnd().endsWith(TOTALS_QUERY)).toBe(true);
      expect(f.sql).not.toMatch(/^(begin|commit);/m);
    }
    const order = files.flatMap((f) => [...f.sql.matchAll(/\('s', '([xy]\d+)', 'f0'/g)].map((m) => m[1]));
    expect(order).toEqual([...b1.genes, ...b2.genes].map((g) => g.locusTag));
    // 各バッチの遺伝子の行は、そのバッチの項目より先
    const all = files.map((f) => f.sql).join("\n");
    expect(all.indexOf("'b.02')\non conflict")).toBeLessThan(all.indexOf("('s', 'y0', 'f0'"));
    expect(all.indexOf("('s', 'x19', 'f0'")).toBeLessThan(all.indexOf("'b.02')\non conflict"));
  });

  it("期待件数は、流す前の中身から順に当てはめた累計", () => {
    const files = toSqlBundle([b1, b2], { maxBytes: 12_000, title: "t", before: new Map() });
    const last = files[files.length - 1]!;
    expect(last.expected).toEqual({ genes: 40, fields: 20 * 3 + 20 * 2 });
    // 累計は減らない(空から入れるとき)
    for (let i = 1; i < files.length; i++) {
      expect(files[i]!.expected.fields).toBeGreaterThanOrEqual(files[i - 1]!.expected.fields);
    }
    // 流す前に b.01 の古い中身(項目が1つ少ない遺伝子と、もう要らない遺伝子)があるとき
    const before = stateOf([{ batchId: "b.01", genes: [...b1.genes.map((g) => gene(g.locusTag, 2)), gene("old", 5)] }]);
    const f2 = toSqlBundle([b1, b2], { maxBytes: 12_000, title: "t", before });
    // 1つ目のファイルの最初で old は消え(項目も cascade で消える)、b.01 の 20 件は古い項目数のまま
    expect(f2[f2.length - 1]!.expected).toEqual({ genes: 40, fields: 100 });
    expect(f2[0]!.sql).toContain("delete from public.gene_annotations where batch_id = 'b.01' and");
  });

  it("遺伝子の行と項目を同じファイルに詰め、最後のファイルのほかは残りが1遺伝子分より小さい", () => {
    const files = toSqlBundle([b1, b2], { maxBytes: 12_000, title: "t", before: new Map() });
    // 1つ目のファイルに、b.01 の遺伝子の行と、その項目の両方が入る
    expect(files[0]!.sql).toContain("on conflict");
    expect(files[0]!.sql).toContain("('s', 'x0', 'f0'");
    // 1遺伝子分の項目(約 1 KB)が入る余りを残して次のファイルに移らない
    for (const f of files.slice(0, -1)) expect(Buffer.byteLength(f.sql)).toBeGreaterThan(12_000 - 2_500);
  });

  it("1つのまとまりが上限を超えるならエラー", () => {
    const big = { batchId: "b", genes: [gene("z", 1, 20_000)] };
    expect(() => toSqlBundle([big], { maxBytes: 12_000, title: "t", before: new Map() })).toThrow(/上限/);
  });
});

describe("toSqlRetag(役割タグの作り直しを変わる遺伝子だけ入れる。Q-24・Q-29)", () => {
  const row = (field: string, value: unknown, size = 0) => ({
    field,
    value: size > 0 ? ["a".repeat(size)] : value,
    sourceDb: "derived" as const,
    sourceId: "P1",
    sourceRelease: "role-tag-map v2",
    retrievedAt: "2026-12-06T00:00:00Z",
    method: "mapped" as const,
    derivedFrom: field === "role_tags" ? "keywords" : "go_ids",
    check: "unchecked" as const,
  });
  const gene = (locusTag: string, withGo: boolean, size = 0): GeneAnnotation => ({
    strainId: "s",
    repliconId: "s:chr",
    locusTag,
    symbol: null,
    fields: [row("role_tags", ["未分類"], size), ...(withGo ? [row("role_tags_go", ["輸送"], size)] : [])],
  });
  const opts = {
    maxBytes: 12_000,
    title: "t",
    preamble: "update public.gene_annotation_fields set source_release = 'x' where field = 'role_tags';",
    before: { genes: 10, fields: 50 },
    oldRows: () => 1,
  };

  it("1つ目の最初に preamble、遺伝子ごとに2項目だけ消して入れる、期待件数は項目の増えた分", () => {
    const files = toSqlRetag([gene("A", true), gene("B", false)], opts);
    expect(files).toHaveLength(1);
    const sql = files[0]!.sql;
    expect(sql.indexOf(opts.preamble)).toBeGreaterThan(0);
    expect(sql.indexOf(opts.preamble)).toBeLessThan(sql.indexOf("delete from"));
    expect(sql).toContain(
      "delete from public.gene_annotation_fields where field in ('role_tags', 'role_tags_go') and (strain_id, locus_tag) in (('s', 'A'), ('s', 'B'));",
    );
    expect(files[0]!.expected).toEqual({ genes: 10, fields: 51 });
    expect(sql.trimEnd().endsWith(TOTALS_QUERY)).toBe(true);
  });

  it("大きさの上限で分ける。preamble は1つ目だけ、期待件数は累計", () => {
    const genes = Array.from({ length: 12 }, (_, i) => gene(`G${i}`, true, 1000));
    const files = toSqlRetag(genes, opts);
    expect(files.length).toBeGreaterThan(1);
    expect(files.filter((f) => f.sql.includes(opts.preamble))).toHaveLength(1);
    for (const f of files) expect(Buffer.byteLength(f.sql)).toBeLessThanOrEqual(opts.maxBytes);
    expect(files.reduce((n, f) => n + f.genes, 0)).toBe(12);
    expect(files[files.length - 1]!.expected).toEqual({ genes: 10, fields: 62 });
  });

  it("role_tags・role_tags_go のほかの項目は入れない", () => {
    const g = gene("A", false);
    g.fields.push({ ...row("role_tags", []), field: "keywords" });
    expect(() => toSqlRetag([g], opts)).toThrow(/keywords/);
  });
});

describe("retryAfterMs(429 のときに待つ時間)", () => {
  it("秒と日時を読み、長すぎる値は 120 秒で止める", () => {
    expect(retryAfterMs("5")).toBe(5000);
    expect(retryAfterMs("1000")).toBe(120_000);
    expect(retryAfterMs("Thu, 01 Jan 2026 00:00:10 GMT", Date.parse("2026-01-01T00:00:00Z"))).toBe(10_000);
    expect(retryAfterMs(null)).toBeNull();
    expect(retryAfterMs("soon")).toBeNull();
  });
});
