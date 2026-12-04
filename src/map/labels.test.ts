import { describe, expect, it } from "vitest";
import { realData } from "../model/fixtures.test-util";
import { spanArc } from "../model/geometry";
import { groupName, groupTicks, isotonic, type LabelBox, layoutLabelAngles, requiredGapPx } from "./labels";
import { normAngle } from "./semantic";

const MG = 4641652;
const box = (width = 40, height = 16): LabelBox => ({ width, height });

/** ラベルの矩形(右半分は左寄せ、左半分は右寄せ、縦は中央)。drawL1 と同じ置き方 */
function rectAt(angle: number, R: number, b: LabelBox) {
  const x = R * Math.sin(angle);
  const y = -R * Math.cos(angle);
  const left = Math.sin(angle) >= 0 ? x : x - b.width;
  return { x: left, y: y - b.height / 2, w: b.width, h: b.height };
}
function overlap(a: ReturnType<typeof rectAt>, b: ReturnType<typeof rectAt>) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}
function noOverlaps(angles: number[], boxes: LabelBox[], R: number) {
  const rects = angles.map((a, i) => rectAt(a, R, boxes[i]!));
  return rects.every((r, i) => rects.slice(i + 1).every((s) => !overlap(r, s)));
}
/** 角度の並びが、一周を一度だけ回る(順番が保たれている) */
function cyclicOrderKept(angles: number[]) {
  let turns = 0;
  for (let i = 0; i < angles.length; i++) turns += normAngle(angles[(i + 1) % angles.length]! - angles[i]!);
  return Math.abs(turns - Math.PI * 2) < 1e-6;
}
/** 2本の線分が交差するか */
function cross(p1: number[], p2: number[], p3: number[], p4: number[]) {
  const d = (a: number[], b: number[], c: number[]) =>
    (b[0]! - a[0]!) * (c[1]! - a[1]!) - (b[1]! - a[1]!) * (c[0]! - a[0]!);
  return d(p1, p2, p3) * d(p1, p2, p4) < 0 && d(p3, p4, p1) * d(p3, p4, p2) < 0;
}

describe("groupName", () => {
  it("頭3文字がそろえば「lac ×3」、違えば「araB ほか2」", () => {
    expect(groupName(["lacY", "lacZ", "lacI"])).toBe("lac ×3");
    expect(groupName(["araB", "ftsZ", "dnaE"])).toBe("araB ほか2");
    expect(groupName(["recA"])).toBe("recA");
  });
});

describe("groupTicks", () => {
  const mgTicks = () =>
    realData()
      .store.all("ecoli-k12-mg1655:chr")
      .map((g) => ({ item: g, symbol: g.symbol, angle: spanArc(g.position, MG).mid }));

  it("MG1655 の L1(半径300px)では lacY・lacZ・lacI が「lac ×3」にまとまり、合計は20", () => {
    const groups = groupTicks(mgTicks(), 300);
    expect(groups.map((g) => g.text)).toContain("lac ×3");
    expect(groups.reduce((s, g) => s + g.members.length, 0)).toBe(20);
  });

  it("拡大すると(半径 5,000px)lac は分かれる", () => {
    const groups = groupTicks(mgTicks(), 5000);
    expect(groups.map((g) => g.text)).toEqual(expect.arrayContaining(["lacY", "lacZ", "lacI"]));
  });

  it("角度 0 をまたいで近い目盛りも1つにまとまる", () => {
    const t = (symbol: string, angle: number) => ({ item: symbol, symbol, angle });
    const groups = groupTicks([t("abcA", 0.001), t("xyzB", Math.PI), t("abcC", Math.PI * 2 - 0.001)], 1000);
    expect(groups.map((g) => g.text).sort()).toEqual(["abc ×2", "xyzB"]);
    const g = groups.find((x) => x.text === "abc ×2")!;
    expect(Math.min(g.angle, Math.PI * 2 - g.angle)).toBeLessThan(1e-9);
  });
});

describe("isotonic", () => {
  it("順番が逆転する所を平均でならす", () => {
    expect(isotonic([1, 3, 2, 4])).toEqual([1, 2.5, 2.5, 4]);
    expect(isotonic([1, 2, 3])).toEqual([1, 2, 3]);
  });
});

describe("layoutLabelAngles", () => {
  const R = 330;

  it("間が空いていれば、ずらさない", () => {
    const angles = [0.3, 1.5, 3.0, 4.5];
    const out = layoutLabelAngles(
      angles,
      angles.map(() => box()),
      R,
    );
    out.forEach((a, i) => expect(a).toBeCloseTo(angles[i]!, 12));
  });

  it("密集していても、順番を保ち、重ならない", () => {
    const angles = Array.from({ length: 10 }, (_, i) => 1.0 + i * 0.01);
    const boxes = angles.map((_, i) => box(30 + (i % 3) * 10));
    const out = layoutLabelAngles(angles, boxes, R);
    expect(cyclicOrderKept(out)).toBe(true);
    expect(noOverlaps(out, boxes, R)).toBe(true);
    // 真ん中あたりは、もとの位置の近くに残る(全体が片側に逃げない)
    const mean = out.reduce((s, a) => s + a, 0) / out.length;
    expect(mean).toBeCloseTo(1.045, 1);
  });

  it("原点(角度 0)をまたいで密集していても、順番が保たれ、重ならない", () => {
    const angles = [6.2, 6.22, 6.25, 6.27, 0.01, 0.03, 0.05].map(normAngle);
    const boxes = angles.map(() => box(36));
    const out = layoutLabelAngles(angles, boxes, R);
    expect(cyclicOrderKept(out)).toBe(true);
    expect(noOverlaps(out, boxes, R)).toBe(true);
  });

  it("MG1655 の20遺伝子(グループ化の後): 重ならず、順番が保たれ、引き出し線が交差しない", () => {
    const ticks = realData()
      .store.all("ecoli-k12-mg1655:chr")
      .map((g) => ({ item: g, symbol: g.symbol, angle: spanArc(g.position, MG).mid }));
    for (const r of [120, 300]) {
      const groups = groupTicks(ticks, r);
      const boxes = groups.map((g) => box(g.text.length * 7 + 4, 16));
      const Rl = r + 28;
      const out = layoutLabelAngles(
        groups.map((g) => g.angle),
        boxes,
        Rl,
      );
      expect(cyclicOrderKept(out)).toBe(true);
      expect(noOverlaps(out, boxes, Rl)).toBe(true);
      // 引き出し線: 目盛りの外(r + 14、もとの角度)→ ラベル(Rl、決めた角度)
      const seg = groups.map((g, i) => [
        [(r + 14) * Math.sin(g.angle), -(r + 14) * Math.cos(g.angle)],
        [Rl * Math.sin(out[i]!), -Rl * Math.cos(out[i]!)],
      ]);
      for (let i = 0; i < seg.length; i++)
        for (let j = i + 1; j < seg.length; j++)
          expect(cross(seg[i]![0]!, seg[i]![1]!, seg[j]![0]!, seg[j]![1]!)).toBe(false);
    }
  });

  it("1つだけ・空でも動く", () => {
    expect(layoutLabelAngles([1], [box()], R)).toEqual([1]);
    expect(layoutLabelAngles([], [], R)).toEqual([]);
  });
});

describe("requiredGapPx", () => {
  it("円の真上では横幅、真横では高さで決まる", () => {
    expect(requiredGapPx(box(40, 16), box(60, 16), 0)).toBeCloseTo(60 + 4);
    expect(requiredGapPx(box(40, 16), box(60, 16), Math.PI / 2)).toBeCloseTo(16 + 4);
  });
});
