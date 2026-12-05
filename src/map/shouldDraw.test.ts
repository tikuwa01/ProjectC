import { describe, expect, it } from "vitest";
import type { Gene } from "../model/types";
import { shouldDraw } from "./drawGenes";

const detailed = (id: string, tags: string[]): Gene =>
  ({
    id,
    repliconId: "r",
    symbol: id,
    synonyms: [],
    locusTag: id,
    position: { start: 1, end: 10, strand: "+" },
    origin: "initial",
    roleTags: tags,
  }) as unknown as Gene;
const neighbor = (id: string): Gene =>
  ({
    id,
    repliconId: "r",
    symbol: id,
    synonyms: [],
    locusTag: id,
    position: { start: 1, end: 10, strand: "+" },
    origin: "neighbor",
  }) as Gene;

const lacZ = detailed("lacZ", ["ラクトース分解"]);
const dnaA = detailed("dnaA", ["DNA複製"]);
const thrA = neighbor("thrA");
const base = { focusGeneId: null, searchIds: null, filter: null, neighbors: false };

describe("shouldDraw(描く遺伝子を決める順番。F-05・F-08)", () => {
  it("検索も絞り込みもない: 詳細のある遺伝子は描き、周辺の遺伝子は寄ったときだけ(今までどおり)", () => {
    expect(shouldDraw(lacZ, base)).toBe(true);
    expect(shouldDraw(thrA, base)).toBe(false);
    expect(shouldDraw(thrA, { ...base, neighbors: true })).toBe(true);
  });

  it("タグの絞り込み: ヒットだけ。周辺の遺伝子は出さない", () => {
    const filter = new Set(["DNA複製"]);
    expect(shouldDraw(dnaA, { ...base, filter })).toBe(true);
    expect(shouldDraw(lacZ, { ...base, filter })).toBe(false);
  });

  it("検索中: 候補だけ。タグより優先し、周辺の遺伝子の候補は倍率に関係なく描く", () => {
    const filter = new Set(["DNA複製"]);
    const searchIds = new Set(["lacZ", "thrA"]);
    expect(shouldDraw(lacZ, { ...base, filter, searchIds })).toBe(true);
    expect(shouldDraw(dnaA, { ...base, filter, searchIds })).toBe(false);
    expect(shouldDraw(thrA, { ...base, filter, searchIds, neighbors: false })).toBe(true);
    // 候補が0件なら、何も描かない
    expect(shouldDraw(lacZ, { ...base, searchIds: new Set() })).toBe(false);
  });

  it("注目中(下見中を含む)の遺伝子は、候補・ヒットでなくても描く", () => {
    const searchIds = new Set(["thrA"]);
    expect(shouldDraw(dnaA, { ...base, focusGeneId: "dnaA", searchIds })).toBe(true);
    expect(shouldDraw(lacZ, { ...base, focusGeneId: "lacZ", filter: new Set(["DNA複製"]) })).toBe(true);
  });
});
