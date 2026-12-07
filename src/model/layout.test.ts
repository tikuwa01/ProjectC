import { describe, expect, it } from "vitest";
import { fictionalData, realData } from "./fixtures.test-util";
import { LIST_LAYOUT, layoutList, layoutStrain, plasmidRadius, type RingLayout, STRAIN_LAYOUT } from "./layout";

function overlaps(a: RingLayout, b: RingLayout): boolean {
  return Math.hypot(a.cx - b.cx, a.cy - b.cy) < a.r + b.r;
}

function noOverlap(rings: RingLayout[]): boolean {
  return rings.every((a, i) => rings.slice(i + 1).every((b) => !overlaps(a, b)));
}

describe("plasmidRadius(平方根で縮める。SPEC.md 7章)", () => {
  it("100 kbp / 1 Mbp は √0.1、5 kbp は下限 0.15、大きいものは上限 0.40", () => {
    expect(plasmidRadius(100_000, 1_000_000)).toBeCloseTo(Math.sqrt(0.1), 12);
    expect(plasmidRadius(5_000, 1_000_000)).toBe(STRAIN_LAYOUT.plasmidMinRadius);
    expect(plasmidRadius(900_000, 1_000_000)).toBe(STRAIN_LAYOUT.plasmidMaxRadius);
  });
});

describe("layoutStrain", () => {
  it("MG1655: 染色体(半径1)が左、プラスミドの枠(present: false、半径0.25)が右。重ならない", () => {
    const mg = realData().strains[0]!;
    const { rings, bounds } = layoutStrain(mg);
    const [chr, frame] = rings;
    expect(chr).toMatchObject({ kind: "chromosome", present: true, r: 1, length: 4641652 });
    expect(frame).toMatchObject({ kind: "plasmid", present: false, r: STRAIN_LAYOUT.absentFrameRadius, length: null });
    expect(frame!.cx).toBeGreaterThan(chr!.cx);
    expect(frame!.cy).toBeCloseTo(chr!.cy);
    expect(noOverlap(rings)).toBe(true);
    // 中心が原点
    expect(bounds.x + bounds.width / 2).toBeCloseTo(0);
    expect(bounds.y + bounds.height / 2).toBeCloseTo(0);
  });

  it("架空データ: プラスミド2本の半径は 0.316 と 0.15、右に縦に並び、3つの環が重ならない", () => {
    const { rings, bounds } = layoutStrain(fictionalData().strain);
    expect(rings.map((r) => r.r)).toEqual([1, Math.sqrt(0.1), 0.15]);
    const [chr, p1, p2] = rings;
    expect(p1!.cx).toBeCloseTo(p2!.cx);
    expect(p1!.cx).toBeGreaterThan(chr!.cx + 1);
    expect(p1!.cy).toBeLessThan(p2!.cy);
    expect(noOverlap(rings)).toBe(true);
    for (const r of rings) {
      expect(r.cx - r.r).toBeGreaterThanOrEqual(bounds.x - 1e-9);
      expect(r.cx + r.r).toBeLessThanOrEqual(bounds.x + bounds.width + 1e-9);
      expect(r.cy - r.r).toBeGreaterThanOrEqual(bounds.y - 1e-9);
      expect(r.cy + r.r).toBeLessThanOrEqual(bounds.y + bounds.height + 1e-9);
    }
  });

  it("プラスミドが多いと、列の高さが染色体の直径(2)を超えないように右へ折り返す(P4 タスクB)", () => {
    const base = fictionalData().strain;
    const plasmid = base.replicons.find((r) => r.kind === "plasmid")!;
    const many = {
      ...base,
      replicons: [
        ...base.replicons,
        ...Array.from({ length: 8 }, (_, i) => ({ ...plasmid, id: `${plasmid.id}-${i}`, name: `q${i}` })),
      ],
    };
    const { rings, bounds } = layoutStrain(many);
    const others = rings.slice(1);
    const xs = [...new Set(others.map((r) => Math.round(r.cx * 1000)))];
    expect(xs.length).toBeGreaterThanOrEqual(2);
    for (const x of xs) {
      const col = others.filter((r) => Math.round(r.cx * 1000) === x);
      const top = Math.min(...col.map((r) => r.cy - r.r));
      const bottom = Math.max(...col.map((r) => r.cy + r.r));
      expect(bottom - top).toBeLessThanOrEqual(2 + 1e-9);
    }
    expect(noOverlap(rings)).toBe(true);
    // 全体の高さは染色体の直径のまま
    expect(bounds.height).toBeCloseTo(2);
  });

  it("present な染色体がない株はエラー", () => {
    const placeholder = realData().strains[2]!;
    expect(() => layoutStrain(placeholder)).toThrow(/染色体がありません/);
  });
});

describe("layoutList", () => {
  /** 角の丸い箱(高さの半分の丸み = カプセル形)の内側に円が収まるか */
  function insideCapsule(ring: RingLayout, body: { x: number; y: number; width: number; height: number }): boolean {
    const rad = body.height / 2;
    const cy = body.y + rad;
    const left = body.x + rad;
    const right = body.x + body.width - rad;
    const nearestX = Math.min(Math.max(ring.cx, left), right);
    return Math.hypot(ring.cx - nearestX, ring.cy - cy) + ring.r <= rad + 1e-9;
  }

  it("MG1655、PCC 6803、準備中1つが順に横に並び、重ならず、全体の中心が (0, 0)", () => {
    const list = layoutList(realData().strains);
    expect(list.map((b) => [b.strainId, b.available])).toEqual([
      ["ecoli-k12-mg1655", true],
      ["synechocystis-pcc6803", true],
      ["placeholder-2", false],
    ]);
    // どの株も同じ幅の枠に入り、体は枠の真ん中(中心どうしの間隔が一定)
    const centers = list.map((b) => b.body.x + b.body.width / 2);
    for (let i = 1; i < list.length; i++) {
      expect(centers[i]! - centers[i - 1]!).toBeCloseTo(LIST_LAYOUT.bodyWidth + LIST_LAYOUT.bodyGap);
      expect(list[i]!.body.x).toBeGreaterThan(list[i - 1]!.body.x + list[i - 1]!.body.width);
    }
    const first = list[0]!.body;
    expect((centers[0]! + centers[centers.length - 1]!) / 2).toBeCloseTo(0);
    expect(first.y + first.height / 2).toBeCloseTo(0);
  });

  it("MG1655 と PCC 6803 の環は体の内側に収まり、準備中の枠には環がない", () => {
    const [mg, syn, p2] = layoutList(realData().strains);
    expect(mg!.rings).toHaveLength(2);
    expect(mg!.scale).toBeGreaterThan(0);
    for (const r of mg!.rings) expect(insideCapsule(r, mg!.body)).toBe(true);
    expect(noOverlap(mg!.rings)).toBe(true);
    expect(syn!.rings).toHaveLength(5);
    for (const r of syn!.rings) expect(insideCapsule(r, syn!.body)).toBe(true);
    expect(noOverlap(syn!.rings)).toBe(true);
    expect(p2!.rings).toEqual([]);
  });

  it("PCC 6803: プラスミド4本は染色体の右に長い順で縦に並び、列の高さは染色体の直径に収まる(Q-18)", () => {
    const { rings } = layoutStrain(realData().strains[1]!);
    const [chr, ...plasmids] = rings;
    expect(plasmids.map((r) => r.name)).toEqual(["pSYSM", "pSYSX", "pSYSA", "pSYSG"]);
    for (const p of plasmids) expect(p.cx).toBeGreaterThan(chr!.cx + chr!.r);
    const top = Math.min(...plasmids.map((p) => p.cy - p.r));
    const bottom = Math.max(...plasmids.map((p) => p.cy + p.r));
    expect(bottom - top).toBeLessThanOrEqual(2 * chr!.r + 1e-9);
    expect(plasmids[3]!.r).toBeCloseTo(0.15);
    expect(noOverlap(rings)).toBe(true);
  });

  it("体の形は株ごと(SPEC.md 4章): MG1655 は桿菌(300×180)、PCC 6803 は球菌(直径 180 の円)、準備中は桿菌。高さは全株で同じ", () => {
    const [mg, syn, p2] = layoutList(realData().strains);
    expect([mg!.body.shape, syn!.body.shape, p2!.body.shape]).toEqual(["rod", "coccus", "rod"]);
    expect([mg!.body.width, mg!.body.height]).toEqual([300, 180]);
    expect([syn!.body.width, syn!.body.height, syn!.body.cornerRadius]).toEqual([180, 180, 90]);
    expect(p2!.body.height).toBe(180);
  });

  it("球菌の体: プラスミドの多い架空の株も円の内側に収まる", () => {
    const base = fictionalData().strain;
    const plasmid = base.replicons.find((r) => r.kind === "plasmid")!;
    const many = {
      ...base,
      appearance: { shape: "coccus" as const, fill: "#ffffff", stroke: "#000000" },
      replicons: [
        ...base.replicons,
        ...[1, 2, 3, 4].map((i) => ({ ...plasmid, id: `${plasmid.id}-${i}`, name: `p${i}` })),
      ],
    };
    const [b] = layoutList([many]);
    expect(b!.body.shape).toBe("coccus");
    for (const r of b!.rings) expect(insideCapsule(r, b!.body)).toBe(true);
    expect(noOverlap(b!.rings)).toBe(true);
  });

  it("架空データの株(プラスミド2本)も体の内側に収まる", () => {
    const [b] = layoutList([fictionalData().strain]);
    expect(b!.rings).toHaveLength(3);
    for (const r of b!.rings) expect(insideCapsule(r, b!.body)).toBe(true);
    expect(noOverlap(b!.rings)).toBe(true);
    // 環の大きさの比は、株の中の配置と同じ
    expect(b!.rings[1]!.r / b!.rings[0]!.r).toBeCloseTo(Math.sqrt(0.1), 12);
  });
});
