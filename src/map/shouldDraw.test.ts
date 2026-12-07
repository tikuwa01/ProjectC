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
const base = { focusGeneId: null, search: null, filter: null, neighbors: false };

describe("shouldDraw(描く遺伝子を決める順番。F-05・F-08)", () => {
  it("検索も絞り込みもない: 初期データも周辺の遺伝子も、寄ったときだけ(P5-1b)", () => {
    expect(shouldDraw(lacZ, base)).toBe(false);
    expect(shouldDraw(thrA, base)).toBe(false);
    expect(shouldDraw(lacZ, { ...base, neighbors: true })).toBe(true);
    expect(shouldDraw(thrA, { ...base, neighbors: true })).toBe(true);
  });

  it("タグの絞り込み(当てはまる id): ヒットだけ。周辺の遺伝子もヒットになれ、倍率に関係なく描く", () => {
    const filter = new Set(["dnaA", "thrA"]);
    expect(shouldDraw(dnaA, { ...base, filter })).toBe(true);
    expect(shouldDraw(thrA, { ...base, filter })).toBe(true);
    expect(shouldDraw(lacZ, { ...base, filter, neighbors: true })).toBe(false);
  });

  it("探す文字: 当てはまるものだけ。周辺の遺伝子も倍率に関係なく描く", () => {
    const search = new Set(["lacZ", "thrA"]);
    expect(shouldDraw(lacZ, { ...base, search })).toBe(true);
    expect(shouldDraw(dnaA, { ...base, search })).toBe(false);
    expect(shouldDraw(thrA, { ...base, search, neighbors: false })).toBe(true);
    // 多すぎて出さないとき(空)は、何も描かない
    expect(shouldDraw(lacZ, { ...base, search: new Set() })).toBe(false);
  });

  it("タグと探す文字の両方: 両方に当てはまるものだけ(かつ)", () => {
    const filter = new Set(["dnaA", "thrA"]);
    const search = new Set(["lacZ", "dnaA"]);
    expect(shouldDraw(dnaA, { ...base, filter, search })).toBe(true);
    expect(shouldDraw(lacZ, { ...base, filter, search })).toBe(false);
    expect(shouldDraw(thrA, { ...base, filter, search })).toBe(false);
  });

  it("注目中(下見中を含む)の遺伝子は、候補・ヒットでなくても描く", () => {
    const search = new Set(["thrA"]);
    expect(shouldDraw(dnaA, { ...base, focusGeneId: "dnaA", search })).toBe(true);
    expect(shouldDraw(lacZ, { ...base, focusGeneId: "lacZ", filter: new Set(["dnaA"]) })).toBe(true);
    expect(shouldDraw(lacZ, { ...base, focusGeneId: "lacZ" })).toBe(true);
  });
});
