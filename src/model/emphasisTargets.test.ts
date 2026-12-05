// 遺伝子強調モード(F-10)の対象の決め方(SPEC.md 4章)。

import { describe, expect, it } from "vitest";
import { emphasisTargets, focusWindow } from "./emphasis";
import { MG_CHR, realData } from "./fixtures.test-util";
import type { Gene } from "./types";

const L = 4_641_652;
const { genes } = realData();
const mg = genes.filter((g) => g.repliconId === MG_CHR);
const neighbor: Gene = {
  ...mg[0]!,
  id: "nb:thrA",
  symbol: "thrA",
  origin: "neighbor",
  position: { start: 337, end: 2799, strand: "+" },
} as Gene;
const ring = [...mg, neighbor];
const byId = (id: string) => ring.find((g) => g.id === id)!;
const none = { filter: new Set<string>(), search: null, tooMany: false, focusGeneId: null };

describe("強調の対象", () => {
  it("絞り込みがなければ、詳細のある遺伝子(初期データ)だけ。周辺の遺伝子は入れない", () => {
    const t = emphasisTargets(ring, L, none);
    expect(t).toHaveLength(20);
    expect(t).not.toContainEqual(neighbor.position);
  });

  it("タグで絞り込み中は、そのヒットだけ", () => {
    const t = emphasisTargets(ring, L, { ...none, filter: new Set(["DNA複製"]) });
    const hits = mg.filter((g) => g.origin !== "neighbor" && "roleTags" in g && g.roleTags.includes("DNA複製"));
    expect(t).toHaveLength(hits.length);
    expect(hits.length).toBeGreaterThan(0);
  });

  it("探す文字のヒット(周辺の遺伝子も)。多すぎて地図に出していないときは、絞り込みなしと同じ", () => {
    const search = new Set([neighbor.id]);
    expect(emphasisTargets(ring, L, { ...none, search })).toEqual([neighbor.position]);
    expect(emphasisTargets(ring, L, { ...none, search: new Set(), tooMany: true })).toHaveLength(20);
  });

  it("注目中の遺伝子は、周辺の遺伝子でも、遺伝子の視点の窓ごと入る", () => {
    const t = emphasisTargets(ring, L, { ...none, focusGeneId: neighbor.id });
    expect(t).toHaveLength(21);
    expect(t[20]).toEqual(focusWindow(neighbor.position!, L));
    // 絞り込み中でも入る
    const f = emphasisTargets(ring, L, { ...none, filter: new Set(["DNA複製"]), focusGeneId: byId(mg[0]!.id).id });
    expect(f.at(-1)).toEqual(focusWindow(mg[0]!.position!, L));
  });
});

describe("注目中の遺伝子の窓", () => {
  it("遺伝子の長さの3倍、最小 3 kbp。遺伝子の中心が真ん中", () => {
    const w = focusWindow({ start: 10_001, end: 13_000, strand: "+" }, L);
    expect(w.end - w.start + 1).toBe(9_000);
    expect((w.start + w.end) / 2).toBeCloseTo(11_500.5, 0);
    const s = focusWindow({ start: 10_001, end: 10_300, strand: "-" }, L);
    expect(s.end - s.start + 1).toBe(3_000);
  });

  it("原点をまたぐ", () => {
    const w = focusWindow({ start: 337, end: 2_799, strand: "+" }, L);
    expect(w.start).toBeGreaterThan(w.end);
    expect(L - w.start + 1 + w.end).toBe(7_389);
  });
});
