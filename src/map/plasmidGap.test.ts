// プラスミドの円と染色体の環の隙間に、目盛りと線が入りきるか(段階 (3)。docs/DESIGN.md 2.6、SPEC.md 4章)。
// 隙間はワールドで「染色体の環の r × 0.3 以上」なので、画面では r_px × 0.3 以上。そこへ両方の環の目盛り
// (外向き tickLength)と線の太さの半分が入る。目盛りは r_px が 40px から薄く出始め、80px で濃さ 1(semantic.ts)。
import { describe, expect, it } from "vitest";
import { distanceToClosed, fitCenterline, unitCenterline } from "../model/bodyShape";
import { realData, shapesData } from "../model/fixtures.test-util";
import { bodyRings, layoutList, type RingLayout, STRAIN_LAYOUT } from "../model/layout";
import { isPlaced } from "../model/types";
import { bandHeight, L1_STYLE } from "./drawGenes";
import { L1_FADE, l1Alpha } from "./semantic";

function gap(chr: RingLayout, p: RingLayout): number {
  return chr.path
    ? distanceToClosed({ x: p.cx, y: p.cy }, chr.path) - p.r
    : Math.hypot(p.cx - chr.cx, p.cy - chr.cy) - p.r - chr.r;
}

/** 本物の5株・架空の7株の一覧の配置と、桿菌を体に沿わせた場合(案4b の試し。Q-37)の、隙間 ÷ 染色体の環の r */
function gapRatios(): { id: string; ratio: number }[] {
  const out: { id: string; ratio: number }[] = [];
  const add = (id: string, rings: RingLayout[]) => {
    const [chr, ...others] = rings;
    for (const p of others) out.push({ id: `${id} ${p.repliconId}`, ratio: gap(chr!, p) / chr!.r });
  };
  for (const strains of [realData().strains, shapesData().strains])
    for (const b of layoutList(strains)) if (b.available) add(b.strainId, b.rings);
  const fit = fitCenterline(unitCenterline("rod"), { x: 0, y: 0, width: 300, height: 180 });
  for (const s of realData().strains.filter((x) => x.appearance?.shape === "rod"))
    add(`${s.id}(案4b)`, bodyRings(s, fit.line, fit.thickness));
  return out;
}

/** 隙間に入るもの(画面の px): 染色体の環の外向きの目盛り + プラスミドの円の外向きの目盛り + 線の太さの半分(2px と 1.5px) */
const INTRUSION = L1_STYLE.tickLength * 2 + 2 / 2 + 1.5 / 2;

describe("プラスミドと染色体の環の隙間と、目盛りの境界", () => {
  const ratios = gapRatios();
  const min = Math.min(...ratios.map((r) => r.ratio));

  it("どの型・どの株でも、隙間 ÷ 環の r ≥ 0.3", () => {
    expect(ratios.length).toBeGreaterThan(10);
    for (const r of ratios) expect(r.ratio, r.id).toBeGreaterThanOrEqual(STRAIN_LAYOUT.columnGap - 1e-9);
  });

  it("目盛りが濃さ 0.5 以上で出る所(環の半径 60px 以上)では、両方の目盛りと線が隙間の中で触れない", () => {
    const r50 = L1_FADE.from + (L1_FADE.to - L1_FADE.from) / 2;
    expect(l1Alpha(r50)).toBeCloseTo(0.5, 9);
    for (const r of ratios) expect(r.ratio * r50, r.id).toBeGreaterThan(INTRUSION);
  });

  it("境界: 触れなくなる環の半径は 59.2px。目盛りが出始める 40px からそこまで(濃さ 0.47 未満)は、向かい合う目盛りが触れうる", () => {
    const touchUntil = INTRUSION / min;
    expect(touchUntil).toBeCloseTo(INTRUSION / STRAIN_LAYOUT.columnGap, 1);
    expect(touchUntil).toBeCloseTo(59.2, 1);
    expect(touchUntil).toBeGreaterThan(L1_FADE.from);
    expect(l1Alpha(touchUntil)).toBeLessThan(0.48);
    // 40px のとき: 隙間 12px に対して目盛りと線 17.75px
    expect(min * L1_FADE.from).toBeLessThan(INTRUSION);
  });

  it("目盛りの長さの前提: 環の半径 60px では、どの遺伝子の弧も 20px 未満なので帯は tickLength のまま(L2 の太い帯にならない)", () => {
    const { strains, genes } = realData();
    const lengthOf = new Map(strains.flatMap((s) => s.replicons).map((r) => [r.id, r.present ? r.length : 0]));
    for (const g of genes.filter(isPlaced)) {
      const len = lengthOf.get(g.repliconId)!;
      const bp =
        g.position.end >= g.position.start
          ? g.position.end - g.position.start + 1
          : len - g.position.start + 1 + g.position.end;
      // 染色体の環が 60px のとき、プラスミドの環はそれより小さい(半径は 0.4 倍まで)ので、弧は染色体の環で測れば足りない。
      // 弧の画面の長さ = 2π × (その環の半径) × bp ÷ 長さ。その環の半径 ≤ 60px で見積もる
      const arcPx = (2 * Math.PI * 60 * bp) / len;
      expect(bandHeight(arcPx, 60), g.id).toBe(L1_STYLE.tickLength);
    }
  });
});
