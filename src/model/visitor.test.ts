import { describe, expect, it } from "vitest";
import { parseStrains } from "./load";
import strainsJson from "../../data/strains.json";
import { parseVisitorNotes, parseVisitorRows } from "./visitor";

const replicons = parseStrains(strainsJson).flatMap((s) => s.replicons);
const ID = "3f8c2a1e-5b6d-4c7e-8f90-123456789abc";
const row = (extra: Record<string, unknown> = {}) => ({
  id: ID,
  strain_id: "ecoli-k12-mg1655",
  replicon_id: "ecoli-k12-mg1655:chr",
  symbol: "testA",
  protein_name: "テストタンパク質",
  alias: null,
  role_tags: ["輸送"],
  description: "説明",
  uniprot_id: "P12345",
  pos_start: 1000,
  pos_end: 2000,
  strand: "+",
  source_note: "https://example.org/paper",
  created_at: "2026-12-05T05:00:00+00:00",
  ...extra,
});

describe("parseVisitorRows", () => {
  it("行を訪問者の遺伝子にする(照合はいつも unchecked、id はデータベースの id)", () => {
    const { genes, skipped } = parseVisitorRows([row()], replicons);
    expect(skipped).toBe(0);
    expect(genes).toEqual([
      {
        id: ID,
        repliconId: "ecoli-k12-mg1655:chr",
        symbol: "testA",
        locusTag: null,
        synonyms: [],
        position: { start: 1000, end: 2000, strand: "+" },
        origin: "visitor",
        proteinName: "テストタンパク質",
        alias: null,
        roleTags: ["輸送"],
        description: "説明",
        uniprotId: "P12345",
        uniprotCheck: "unchecked",
        positionCheck: "unchecked",
        createdAt: "2026-12-05T05:00:00+00:00",
        sourceNote: "https://example.org/paper",
      },
    ]);
  });

  it("位置のない行は位置 null(地図に置けない)", () => {
    const { genes } = parseVisitorRows([row({ pos_start: null, pos_end: null, strand: null })], replicons);
    expect(genes[0]!.position).toBeNull();
    expect(genes[0]!.positionCheck).toBeNull();
  });

  it("形の合わない行は捨てて数える(地図は止めない)", () => {
    const bad = [
      row({ id: "not-a-uuid" }),
      row({ replicon_id: "nowhere" }),
      row({ strain_id: "synechocystis-pcc6803" }), // 別の株の DNA 分子を名乗る
      row({ replicon_id: "ecoli-k12-mg1655:plasmid" }), // present でない
      row({ pos_end: 4641653 }), // 長さを超える
      row({ strand: "x" }),
      row({ symbol: " " }),
      null,
      "x",
    ];
    const { genes, skipped } = parseVisitorRows([...bad, row()], replicons);
    expect(genes).toHaveLength(1);
    expect(skipped).toBe(bad.length);
  });

  it("配列でなければ空", () => {
    expect(parseVisitorRows({ error: 1 }, replicons)).toEqual({ genes: [], skipped: 0 });
  });
});

describe("parseVisitorNotes", () => {
  it("形の合う行だけを補足にする", () => {
    const rows = [
      {
        id: "11111111-1111-4111-8111-111111111111",
        note: "メモ",
        source_note: null,
        created_at: "2026-12-15T00:00:00Z",
      },
      { id: "x", note: "id が違う" },
      { id: "22222222-2222-4222-8222-222222222222", note: "  " },
    ];
    expect(parseVisitorNotes(rows)).toEqual([
      { id: "11111111-1111-4111-8111-111111111111", note: "メモ", sourceNote: null, createdAt: "2026-12-15T00:00:00Z" },
    ]);
    expect(parseVisitorNotes(null)).toEqual([]);
  });
});
