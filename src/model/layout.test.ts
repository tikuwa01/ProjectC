import { describe, expect, it } from "vitest";
import { distanceToClosed, fitCenterline, tubeOutline, unitCenterline } from "./bodyShape";
import { fictionalData, PLACEHOLDER, realData, realWithPlaceholder, shapesData } from "./fixtures.test-util";
import {
  BODY_RING_LAYOUT,
  bodyRings,
  LIST_LAYOUT,
  layoutList,
  layoutStrain,
  listRows,
  listPerRow,
  plasmidRadius,
  type RingLayout,
  STRAIN_LAYOUT,
} from "./layout";
import type { ShapeParams, Strain } from "./types";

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
    const placeholder = realWithPlaceholder().find((s) => s.id === PLACEHOLDER)!;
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

  it("MG1655、PCC 6803、B. subtilis 168、S. aureus NCTC 8325、S. elongatus PCC 7942 が順に1行に並び、重ならず、全体の中心が (0, 0)", () => {
    const list = layoutList(realData().strains);
    expect(list.map((b) => [b.strainId, b.available])).toEqual([
      ["ecoli-k12-mg1655", true],
      ["synechocystis-pcc6803", true],
      ["bsubtilis-168", true],
      ["saureus-nctc8325", true],
      ["synechococcus-pcc7942", true],
    ]);
    const centers = list.map((b) => b.body.x + b.body.width / 2);
    for (let i = 1; i < list.length; i++) {
      expect(centers[i]! - centers[i - 1]!).toBeCloseTo(LIST_LAYOUT.bodyWidth + LIST_LAYOUT.bodyGap);
      expect(list[i]!.body.x).toBeGreaterThan(list[i - 1]!.body.x + list[i - 1]!.body.width);
    }
    const first = list[0]!.body;
    expect((centers[0]! + centers[centers.length - 1]!) / 2).toBeCloseTo(0);
    expect(first.y + first.height / 2).toBeCloseTo(0);
  });

  it("準備中の枠を足して6つにすると、3株ずつ2行に並び、重ならず、全体の中心が (0, 0)", () => {
    const list = layoutList(realWithPlaceholder());
    expect(list.map((b) => b.available)).toEqual([true, true, true, true, true, false]);
    // どの株も同じ幅の枠に入り、体は枠の真ん中(中心どうしの間隔が一定)
    // 6つは 3 + 3 の2行(1行に最大5株。listRows)
    const rows = [list.slice(0, 3), list.slice(3)];
    for (const row of rows) {
      const centers = row.map((b) => b.body.x + b.body.width / 2);
      for (let i = 1; i < row.length; i++) {
        expect(centers[i]! - centers[i - 1]!).toBeCloseTo(LIST_LAYOUT.bodyWidth + LIST_LAYOUT.bodyGap);
        expect(row[i]!.body.x).toBeGreaterThan(row[i - 1]!.body.x + row[i - 1]!.body.width);
        expect(row[i]!.body.y).toBe(row[0]!.body.y);
      }
      expect((centers[0]! + centers[centers.length - 1]!) / 2).toBeCloseTo(0);
    }
    const top = rows[0]![0]!.body;
    const bottom = rows[1]![0]!.body;
    expect(bottom.y).toBeGreaterThan(top.y + top.height);
    expect((top.y + bottom.y + bottom.height) / 2).toBeCloseTo(0);
  });

  it("MG1655 と PCC 6803 の環は体の内側に収まり、準備中の枠には環がない", () => {
    const list = layoutList(realWithPlaceholder());
    const [mg, syn] = list;
    const p2 = list.find((b) => b.strainId === PLACEHOLDER);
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
    const list = layoutList(realWithPlaceholder());
    const [mg, syn] = list;
    const p2 = list.find((b) => b.strainId === PLACEHOLDER);
    expect([mg!.body.shape, syn!.body.shape, p2!.body.shape]).toEqual(["rod", "coccus", "rod"]);
    expect([mg!.body.width, mg!.body.height]).toEqual([300, 180]);
    expect([syn!.body.width, syn!.body.height, syn!.body.cornerRadius]).toEqual([180, 180, 90]);
    expect(p2!.body.height).toBe(180);
    // 黄色ブドウ球菌は球菌(BacDive 14451。SPEC.md 4章)
    expect(list.find((b) => b.strainId === "saureus-nctc8325")!.body.shape).toBe("coccus");
    // PCC 7942 は桿菌(mBio 2021 ほか。SPEC.md 7章)
    expect(list.find((b) => b.strainId === "synechococcus-pcc7942")!.body.shape).toBe("rod");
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

describe("一覧の折り返し(P5-1)", () => {
  it("listRows: 1行に最大5株。行の数は ceil(n/5)、上の行から詰める", () => {
    expect(listRows(0)).toEqual([]);
    expect([1, 2, 3, 4, 5].map((n) => listRows(n))).toEqual([[1], [2], [3], [4], [5]]);
    expect(listRows(6)).toEqual([3, 3]);
    expect(listRows(7)).toEqual([4, 3]);
    expect(listRows(8)).toEqual([4, 4]);
    expect(listRows(9)).toEqual([5, 4]);
    expect(listRows(10)).toEqual([5, 5]);
    expect(listRows(11)).toEqual([4, 4, 3]);
    expect(listRows(12)).toEqual([4, 4, 4]);
    for (let n = 1; n <= 30; n++) {
      const r = listRows(n);
      expect(r.reduce((a, b) => a + b, 0)).toBe(n);
      expect(Math.max(...r)).toBeLessThanOrEqual(LIST_LAYOUT.maxPerRow);
      // 最後の行のほかは同じ数(上の行から詰める)
      expect(new Set(r.slice(0, -1)).size).toBeLessThanOrEqual(1);
      expect(r.length).toBe(Math.ceil(n / LIST_LAYOUT.maxPerRow));
    }
  });

  /** 実データの2株を写して、n 株の一覧を作る(id と並びだけ変える) */
  function manyStrains(n: number) {
    const base = realData().strains;
    return Array.from({ length: n }, (_, i) => {
      const s = base[i % 2]!;
      return { ...s, id: `copy-${i + 1}`, displayOrder: n - i };
    });
  }

  it("5株までは1行(今までと同じ座標の決まり)。6株目から2行目になる", () => {
    const five = layoutList(manyStrains(5));
    expect(new Set(five.map((b) => b.body.y)).size).toBe(1);
    expect(five[0]!.body.y + five[0]!.body.height / 2).toBeCloseTo(0);
    const six = layoutList(manyStrains(6));
    const ys = [...new Set(six.map((b) => b.body.y))].sort((a, b) => a - b);
    expect(ys).toHaveLength(2);
    expect(ys[1]! - ys[0]!).toBeCloseTo(LIST_LAYOUT.bodyHeight + LIST_LAYOUT.rowGap);
    // displayOrder の順: 1〜3 が上の行、4〜6 が下の行
    expect(six.slice(0, 3).every((b) => b.body.y === ys[0])).toBe(true);
    expect(six.slice(3).every((b) => b.body.y === ys[1])).toBe(true);
  });

  it("10株: 5+5。各行は中央にそろい、全体の中心が (0, 0)。体どうしは重ならず、環は自分の体の中", () => {
    const list = layoutList(manyStrains(10));
    const center = (b: (typeof list)[number]) => b.body.x + b.body.width / 2;
    for (const row of [list.slice(0, 5), list.slice(5)]) {
      expect((center(row[0]!) + center(row[4]!)) / 2).toBeCloseTo(0);
      for (let i = 1; i < row.length; i++)
        expect(row[i]!.body.x).toBeGreaterThan(row[i - 1]!.body.x + row[i - 1]!.body.width);
    }
    const top = Math.min(...list.map((b) => b.body.y));
    const bottom = Math.max(...list.map((b) => b.body.y + b.body.height));
    expect((top + bottom) / 2).toBeCloseTo(0);
    for (const b of list) {
      for (const r of b.rings) {
        expect(r.cy - r.r).toBeGreaterThanOrEqual(b.body.y);
        expect(r.cy + r.r).toBeLessThanOrEqual(b.body.y + b.body.height);
      }
    }
  });

  it("狭い画面(幅 600px 未満)は1行に最大3株、広い画面は5株(2026-12-08)", () => {
    expect(listPerRow(390)).toBe(3);
    expect(listPerRow(599)).toBe(3);
    expect(listPerRow(600)).toBe(5);
    expect(listPerRow(1280)).toBe(5);
    expect([4, 5, 6, 7].map((n) => listRows(n, 3))).toEqual([
      [2, 2],
      [3, 2],
      [3, 3],
      [3, 3, 1],
    ]);
    const narrow = layoutList(manyStrains(5), 3);
    const ys = [...new Set(narrow.map((b) => b.body.y))].sort((a, b) => a - b);
    expect(ys).toHaveLength(2);
    expect(narrow.slice(0, 3).every((b) => b.body.y === ys[0])).toBe(true);
    // 実データ(今の5株)も、狭い画面では2行以上(3 + 2)
    expect(new Set(layoutList(realData().strains, 3).map((b) => b.body.y)).size).toBeGreaterThanOrEqual(2);
  });

  it("7株: 4+3。下の行も中央にそろう", () => {
    const list = layoutList(manyStrains(7));
    const center = (b: (typeof list)[number]) => b.body.x + b.body.width / 2;
    expect((center(list[4]!) + center(list[6]!)) / 2).toBeCloseTo(0);
    expect(list[4]!.body.y).toBeGreaterThan(list[3]!.body.y);
  });
});

/** 点が多角形の中か(偶奇) */
function inside(p: { x: number; y: number }, poly: readonly { x: number; y: number }[]): boolean {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}

describe("弧菌・らせん菌の配置(段階 (2)。docs/DESIGN.md 2.6)", () => {
  const { strains } = shapesData();
  const list = layoutList(strains);
  const byId = new Map(list.map((b) => [b.strainId, b]));
  const vibrios = list.filter((b) => b.body.shape === "vibrio");
  const spirals = list.filter((b) => b.body.shape === "spiral");

  it("今の5株(rod・coccus)は輪郭も座布団も持たない", () => {
    for (const b of layoutList(realData().strains)) {
      expect(b.body.outline).toBeUndefined();
      expect(b.body.halo).toBeUndefined();
      expect(b.rings.every((r) => r.path === undefined)).toBe(true);
    }
  });

  it("弧菌の染色体は体に沿う閉曲線。r = 周の長さ ÷ 2π、原点は上側の真ん中、体の輪郭の中", () => {
    expect(vibrios).toHaveLength(3);
    for (const b of vibrios) {
      const [chr] = b.rings;
      expect(chr!.path).toBeDefined();
      const path = chr!.path!;
      expect(path.length).toBeGreaterThanOrEqual(BODY_RING_LAYOUT.points);
      let per = 0;
      for (let i = 0; i < path.length; i++)
        per += Math.hypot(path[(i + 1) % path.length]!.x - path[i]!.x, path[(i + 1) % path.length]!.y - path[i]!.y);
      expect(chr!.r).toBeCloseTo(per / (2 * Math.PI), 6);
      expect(path.every((p) => inside(p, b.body.outline!))).toBe(true);
      // 線から体の縁まで、少なくとも余白(太さ × 0.14)の 9 割
      const pad = b.scale * BODY_RING_LAYOUT.padding;
      expect(
        Math.min(...path.filter((_, i) => i % 9 === 0).map((p) => distanceToClosed(p, b.body.outline!))),
      ).toBeGreaterThan(pad * 0.9);
      const xs = path.map((p) => p.x);
      expect(path[0]!.x).toBeCloseTo((Math.min(...xs) + Math.max(...xs)) / 2, 6);
    }
  });

  it("弧菌のプラスミドの円は体の中で、染色体の環の線と離れている(最小の距離 > 0)・円どうしも重ならない", () => {
    for (const b of vibrios) {
      const [chr, ...others] = b.rings;
      for (const p of others) {
        const gap = distanceToClosed({ x: p.cx, y: p.cy }, chr!.path!) - p.r;
        expect(gap, `${b.strainId} ${p.repliconId}`).toBeGreaterThan(0);
        // 隙間は余白(太さ × 0.14)の半分より広い
        expect(gap).toBeGreaterThan(b.scale * BODY_RING_LAYOUT.padding * 0.5);
        expect(inside({ x: p.cx, y: p.cy }, chr!.path!)).toBe(false);
        expect(distanceToClosed({ x: p.cx, y: p.cy }, b.body.outline!)).toBeGreaterThan(p.r);
      }
      expect(noOverlap(others)).toBe(true);
    }
    // プラスミド4本の株でも体の中に収まる
    expect(byId.get("test-fictional-shape-v3")!.rings).toHaveLength(5);
  });

  it("らせん菌は今の桿菌と同じ円の環 + 環ごとの座布団(半径 × 1.04)", () => {
    expect(spirals).toHaveLength(2);
    const rod = byId.get("test-fictional-shape-r1")!;
    const s1 = byId.get("test-fictional-shape-s1")!;
    expect(s1.body.outline).toBeDefined();
    expect(s1.rings.every((r) => r.path === undefined)).toBe(true);
    expect(s1.body.halo).toHaveLength(s1.rings.length);
    s1.body.halo!.forEach((h, i) => {
      expect(h.cx).toBe(s1.rings[i]!.cx);
      expect(h.r).toBeCloseTo(s1.rings[i]!.r * 1.04, 9);
    });
    // 同じ大きさの体(幅 300)・同じ倍率の決まり: 染色体の大きさは、同じ並びの桿菌と同じ
    expect(s1.body.width).toBe(rod.body.width);
    const sameLayout = layoutStrain(strains.find((s) => s.id === "test-fictional-shape-s1")!);
    expect(s1.rings[0]!.r).toBeCloseTo(sameLayout.rings[0]!.r * s1.scale, 9);
  });

  it("体の輪郭は体の箱の中、並びの位置(枠)は型によらない", () => {
    for (const b of [...vibrios, ...spirals]) {
      const xs = b.body.outline!.map((p) => p.x);
      const ys = b.body.outline!.map((p) => p.y);
      expect(Math.min(...xs)).toBeGreaterThanOrEqual(b.body.x - 1e-6);
      expect(Math.max(...xs)).toBeLessThanOrEqual(b.body.x + b.body.width + 1e-6);
      expect(Math.min(...ys)).toBeGreaterThanOrEqual(b.body.y - 1e-6);
      expect(Math.max(...ys)).toBeLessThanOrEqual(b.body.y + b.body.height + 1e-6);
      expect(b.body.width).toBe(LIST_LAYOUT.bodyWidth);
    }
  });
});

/** プラスミドの円と染色体の環の線の隙間(ワールド)。体に沿う環は閉曲線までの距離、円の環は中心どうしの距離から */
function plasmidGap(chr: RingLayout, p: RingLayout): number {
  return chr.path
    ? distanceToClosed({ x: p.cx, y: p.cy }, chr.path) - p.r
    : Math.hypot(p.cx - chr.cx, p.cy - chr.cy) - p.r - chr.r;
}

describe("プラスミドの置き場: どの型でも隙間 ≥ 染色体の環の r × 0.3(段階 (3)。SPEC.md 4章)", () => {
  const BOX = { x: 0, y: 0, width: 300, height: 180 };
  const v3 = shapesData().strains.find((s) => s.id === "test-fictional-shape-v3")!;
  /** v3 のレプリコンを n 本のプラスミドまで使い、absent なら1本目を present: false にした株 */
  const variant = (n: number, absent: boolean): Strain => ({
    ...v3,
    replicons: v3.replicons
      .slice(0, n + 1)
      .map((r, i) => (absent && i === 1 ? { ...r, present: false, length: null } : r)),
  });
  /** 体に沿う環を、型と数値を決めて直に作る(rod は案4b の試し。Q-37) */
  const bodyCase = (shape: "vibrio" | "rod", strain: Strain, params?: ShapeParams) => {
    const fit = fitCenterline(unitCenterline(shape, params), BOX);
    return { fit, rings: bodyRings(strain, fit.line, fit.thickness) };
  };
  const check = (label: string, rings: RingLayout[], outline?: readonly { x: number; y: number }[]) => {
    const [chr, ...others] = rings;
    for (const p of others) {
      expect(p.r, `${label} ${p.repliconId} 半径`).toBeGreaterThan(0);
      expect(plasmidGap(chr!, p), `${label} ${p.repliconId} 隙間`).toBeGreaterThanOrEqual(
        STRAIN_LAYOUT.columnGap * chr!.r - 1e-9,
      );
      if (outline) expect(distanceToClosed({ x: p.cx, y: p.cy }, outline), `${label} 体の中`).toBeGreaterThan(p.r);
      if (chr!.path) expect(inside({ x: p.cx, y: p.cy }, chr!.path), `${label} 環の外`).toBe(false);
    }
    expect(noOverlap(others), `${label} 円どうし`).toBe(true);
  };

  it("本物の5株・架空の株(体の形の7株・プラスミド2本の株)の一覧の配置", () => {
    for (const strains of [realData().strains, shapesData().strains, [fictionalData().strain]]) {
      for (const b of layoutList(strains)) {
        if (!b.available) continue;
        // らせん菌(円の環 + 座布団)は、円が管の外に出るのが決まり(段階 (2))なので、体の中は体に沿う環だけ見る
        check(b.strainId, b.rings, b.rings[0]!.path ? b.body.outline : undefined);
      }
    }
  });

  it("弧菌: 読み込みで許す数値の範囲(縦横比 × 曲がり × プラスミド 0〜4本 + present: false)。段階 (2) では縦横比 2.5・4本で半径がマイナスになった", () => {
    for (const aspect of [2.5, 3, 3.5, 4.6, 6])
      for (const bend of [30, 85, 140])
        for (const n of [0, 1, 2, 4])
          for (const absent of [false, true]) {
            if (absent && n === 0) continue;
            const { fit, rings } = bodyCase("vibrio", variant(n, absent), { aspect, bend });
            check(`a${aspect} b${bend} n${n}${absent ? " absent" : ""}`, rings, tubeOutline(fit.line, fit.thickness));
            expect(rings.slice(1).every((p) => p.r > 0)).toBe(true);
          }
  });

  it("桿菌を体に沿わせた場合(案4b の試し): 本物の3株と架空の株で隙間・体の中。閉曲線は円の環より周が長い", () => {
    const rods = [...realData().strains, ...shapesData().strains].filter((s) => s.appearance?.shape === "rod");
    expect(rods.map((s) => s.id)).toEqual(
      expect.arrayContaining(["ecoli-k12-mg1655", "bsubtilis-168", "synechococcus-pcc7942", "test-fictional-shape-r1"]),
    );
    const circleR = layoutList(realData().strains).find((b) => b.strainId === "ecoli-k12-mg1655")!.rings[0]!.r;
    for (const s of rods) {
      const { fit, rings } = bodyCase("rod", s);
      const outline = tubeOutline(fit.line, fit.thickness);
      check(s.id, rings, outline);
      expect(rings[0]!.path!.every((p) => inside(p, outline))).toBe(true);
      expect(rings[0]!.r).toBeGreaterThan(circleR);
    }
    // プラスミド4本でも入る(閉曲線を縮め、円を小さくする)
    for (const absent of [false, true])
      check(`rod 4本${absent ? " absent" : ""}`, bodyCase("rod", variant(4, absent)).rings);
  });

  it("プラスミドがない弧菌は、閉曲線が中心線全体を使う(段階 (2) と同じ)", () => {
    const v2 = layoutList(shapesData().strains).find((b) => b.strainId === "test-fictional-shape-v2")!;
    expect(v2.rings).toHaveLength(1);
    const xs = v2.rings[0]!.path!.map((p) => p.x);
    const pad = v2.scale * BODY_RING_LAYOUT.padding;
    expect(Math.min(...xs) - v2.body.x).toBeCloseTo(pad, 0);
    expect(v2.body.x + v2.body.width - Math.max(...xs)).toBeCloseTo(pad, 0);
  });
});
