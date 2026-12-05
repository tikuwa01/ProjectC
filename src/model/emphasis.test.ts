// 遺伝子強調モードの変換(F-10、SPEC.md 4章)のテスト。
// 決まり: 同じ環の中では、縮める前に長い区間ほど、縮めたあとも長い(T の前後も含めて)。

import { describe, expect, it } from "vitest";
import genesJson from "../../data/genes_initial.json";
import { TAU } from "./geometry";
import {
  blendProjection,
  compressedLength,
  EMPHASIS,
  emphasizedProjection,
  type Projection,
  uniformProjection,
} from "./projection";

const L = 4_641_652;
const MG = (genesJson as { genes: { symbol: string; position: { start: number; end: number } }[] }).genes;
const spans = MG.map((g) => g.position);

/** 区間(前の遺伝子の終わりの次から、次の遺伝子の始まりの前まで)の弧の長さ */
function gapArc(p: Projection, endOfPrev: number, startOfNext: number): number {
  const a0 = p.arcOf({ start: endOfPrev, end: endOfPrev }).end;
  let a1 = p.angleOf(startOfNext);
  while (a1 < a0) a1 += TAU;
  return a1 - a0;
}

/** 決まった種から作る乱数(テストを毎回同じにする) */
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2 ** 31;
    return s / 2 ** 31;
  };
}

describe("縮めた長さ(compressedLength)", () => {
  it("T でつながり、長さが増えると必ず増える(T の前後も)", () => {
    const { T } = EMPHASIS;
    expect(compressedLength(T - 1e-9)).toBeCloseTo(compressedLength(T), 6);
    const xs = [1, 10, 99, 100, 101, 500, 999, 1000, 1001, 2848, 9_900, 10_100, 35_000, 685_000, 1_000_000, 4_000_000];
    for (let i = 1; i < xs.length; i++) expect(compressedLength(xs[i]!)).toBeGreaterThan(compressedLength(xs[i - 1]!));
  });
});

describe("遺伝子強調モードの変換(emphasizedProjection)", () => {
  const p = emphasizedProjection(L, spans);

  it("座標1は角度 0。1周で 0〜2π、並び順は変わらない(単調)", () => {
    expect(p.angleOf(1)).toBe(0);
    let prev = -1;
    for (let pos = 1; pos <= L; pos += 997) {
      const a = p.angleOf(pos);
      expect(a).toBeGreaterThanOrEqual(prev);
      expect(a).toBeLessThan(TAU);
      prev = a;
    }
    const order = [...MG].sort((a, b) => a.position.start - b.position.start).map((g) => g.symbol);
    const byAngle = [...MG].sort((a, b) => p.arcOf(a.position).mid - p.arcOf(b.position).mid).map((g) => g.symbol);
    expect(byAngle).toEqual(order);
  });

  it("角度 → 塩基は、塩基 → 角度の逆", () => {
    for (const pos of [1, 2, 363_231, 366_305, 2_336_793, L]) expect(p.bpAt(p.angleOf(pos) + 1e-12)).toBe(pos);
  });

  it("対象の遺伝子は通常より大きく(約80倍)、遺伝子側は円周の6割まで", () => {
    const lacZ = MG.find((g) => g.symbol === "lacZ")!.position;
    const u = uniformProjection(L);
    const ratio = (p.arcOf(lacZ).end - p.arcOf(lacZ).start) / (u.arcOf(lacZ).end - u.arcOf(lacZ).start);
    expect(ratio).toBeGreaterThan(60);
    expect(ratio).toBeCloseTo(p.magnification, 6);
    const geneAngle = spans.reduce((s, sp) => s + (p.arcOf(sp).end - p.arcOf(sp).start), 0);
    expect(geneAngle / TAU).toBeLessThanOrEqual(EMPHASIS.maxGeneShare + 1e-9);
  });

  it("MG1655: 縮める前に長い区間ほど、縮めたあとも長い(lac の間 2,848 bp < 35 kbp の間 を含む)", () => {
    const sorted = [...spans].sort((a, b) => a.start - b.start);
    const gaps = sorted.map((s, i) => {
      const next = sorted[(i + 1) % sorted.length]!;
      const bp = (((next.start - s.end - 1) % L) + L) % L;
      return { bp, arc: gapArc(p, s.end, next.start) };
    });
    const byBp = [...gaps].sort((a, b) => a.bp - b.bp);
    for (let i = 1; i < byBp.length; i++) expect(byBp[i]!.arc).toBeGreaterThanOrEqual(byBp[i - 1]!.arc);
    const lac = gaps.find((g) => g.bp === 2848)!;
    const short35 = gaps.filter((g) => g.bp > 30_000).sort((a, b) => a.bp - b.bp)[0]!;
    expect(lac.arc).toBeLessThan(short35.arc);
  });

  it("ランダムな遺伝子の並びでも、同じ環の中の区間の長さの順と弧の長さの順は同じ(T の前後の長さを含む)", () => {
    const rand = rng(42);
    const len = 1_000_000;
    for (let trial = 0; trial < 30; trial++) {
      const n = 3 + Math.floor(rand() * 15);
      const gapPool = [99, 101, 999, 1001, 9_900, 10_100, 50, 500, 3_000, 30_000, 200_000];
      let pos = 1 + Math.floor(rand() * 1000);
      const ts: { start: number; end: number }[] = [];
      for (let i = 0; i < n && pos < len - 5000; i++) {
        const glen = 300 + Math.floor(rand() * 3000);
        ts.push({ start: pos, end: pos + glen - 1 });
        pos += glen + gapPool[Math.floor(rand() * gapPool.length)]!;
      }
      const q = emphasizedProjection(len, ts);
      const gaps = ts.map((s, i) => {
        const next = ts[(i + 1) % ts.length]!;
        return { bp: (((next.start - s.end - 1) % len) + len) % len, arc: gapArc(q, s.end, next.start) };
      });
      const byBp = [...gaps].sort((a, b) => a.bp - b.bp);
      for (let i = 1; i < byBp.length; i++)
        if (byBp[i]!.bp > byBp[i - 1]!.bp) expect(byBp[i]!.arc).toBeGreaterThan(byBp[i - 1]!.arc);
    }
  });

  it("縮めた区間(点線で描く)は T 以上の区間。周辺の遺伝子は拡大した側だけ", () => {
    expect(p.compressed.length).toBeGreaterThan(10);
    const lacZ = MG.find((g) => g.symbol === "lacZ")!.position;
    expect(p.magnifiedAt(lacZ.start + 10)).toBe(true);
    // gyrA から遠く離れた区間の真ん中
    const far = p.compressed.reduce((a, b) => ((b.end - b.start + L) % L > (a.end - a.start + L) % L ? b : a));
    expect(p.magnifiedAt(far.start + Math.floor(((far.end - far.start + L) % L) / 2))).toBe(false);
  });

  it("原点をまたぐ遺伝子・区間でも1周になる", () => {
    const q = emphasizedProjection(100_000, [
      { start: 99_000, end: 500 },
      { start: 40_000, end: 41_000 },
    ]);
    expect(q.angleOf(1)).toBe(0);
    const wrap = q.arcOf({ start: 99_000, end: 500 });
    expect(wrap.end).toBeGreaterThan(TAU);
    expect(q.bpAt(q.angleOf(99_500) + 1e-12)).toBe(99_500);
    expect(q.bpAt(q.angleOf(200) + 1e-12)).toBe(200);
  });

  it("対象がない、縮める区間がないときは等速(通常と同じ)", () => {
    expect(emphasizedProjection(L, [])).toBe(uniformProjection(L));
    expect(emphasizedProjection(10_000, [{ start: 1, end: 9_950 }])).toBe(uniformProjection(10_000));
  });
});

describe("混ぜた変換(切り替えのアニメーション)", () => {
  const u = uniformProjection(L);
  const e = emphasizedProjection(L, spans);
  it("両端は元の変換そのもの、途中も並び順は変わらない", () => {
    expect(blendProjection(u, e, 0)).toBe(u);
    expect(blendProjection(u, e, 1)).toBe(e);
    const m = blendProjection(u, e, 0.4);
    let prev = -1;
    for (let pos = 1; pos <= L; pos += 4999) {
      expect(m.angleOf(pos)).toBeGreaterThanOrEqual(prev);
      prev = m.angleOf(pos);
    }
    for (const pos of [1, 363_231, 2_000_000]) expect(m.bpAt(m.angleOf(pos) + 1e-12)).toBe(pos);
  });
});
