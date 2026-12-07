import { describe, expect, it } from "vitest";
import { screenToWorld, worldToScreen } from "../map/camera";
import { angleToPoint, spanArc, TAU } from "../model/geometry";
import { layoutList, type RingLayout } from "../model/layout";
import { FICT_CHR, FICT_P1, fictionalData, MG_CHR, realData } from "../model/fixtures.test-util";
import {
  geneWindowBp,
  HITS_VIEW,
  type Insets,
  ringsBounds,
  strainPadding,
  viewForGene,
  viewForGroup,
  viewForHits,
  viewForList,
  viewForStrain,
  VIEW,
} from "./viewFor";

const DESKTOP = { width: 1280, height: 720 };
const PHONE = { width: 412, height: 839 };
const PHONE_LANDSCAPE = { width: 839, height: 412 };

const real = realData();
const mg = layoutList(real.strains).find((b) => b.available)!;
const fict = fictionalData();
const fb = layoutList([fict.strain])[0]!;
const ringOf = (b: typeof mg, id: string) => b.rings.find((r) => r.repliconId === id)! as RingLayout;

describe("株の視点", () => {
  for (const vp of [DESKTOP, PHONE, PHONE_LANDSCAPE]) {
    it(`環とラベルの余白が画面に収まり、L1 の大きさになる(${vp.width}×${vp.height})`, () => {
      for (const b of [mg, fb]) {
        const cam = viewForStrain(b, vp);
        const box = ringsBounds(b.rings);
        const tl = worldToScreen(cam, { x: box.x, y: box.y });
        const br = worldToScreen(cam, { x: box.x + box.width, y: box.y + box.height });
        const pad = strainPadding(vp);
        expect(tl.x).toBeGreaterThanOrEqual(pad - 1e-6);
        expect(tl.y).toBeGreaterThanOrEqual(pad - 1e-6);
        expect(br.x).toBeLessThanOrEqual(vp.width - pad + 1e-6);
        expect(br.y).toBeLessThanOrEqual(vp.height - pad + 1e-6);
        // 染色体の半径が 80px 以上(L1 の濃さが 1)
        expect(b.rings[0]!.r * cam.k).toBeGreaterThanOrEqual(80);
      }
    });
  }
});

describe("遺伝子の視点(DESIGN.md 4.6.1)", () => {
  it("窓は遺伝子の長さの3倍、最小 3 kbp", () => {
    expect(geneWindowBp({ start: 1, end: 3000, strand: "+" }, 1_000_000)).toBe(9000);
    expect(geneWindowBp({ start: 1, end: 500, strand: "+" }, 1_000_000)).toBe(VIEW.geneWindowMinBp);
    expect(geneWindowBp({ start: 1, end: 3000, strand: "+" }, 5000)).toBe(5000);
  });

  const cases = [
    ...real.store.all(MG_CHR).map((g) => ({ name: g.symbol, ring: ringOf(mg, MG_CHR), g })),
    ...fict.store.all(FICT_CHR).map((g) => ({ name: g.symbol, ring: ringOf(fb, FICT_CHR), g })),
    ...fict.store.all(FICT_P1).map((g) => ({ name: g.symbol, ring: ringOf(fb, FICT_P1), g })),
  ];
  for (const vp of [DESKTOP, PHONE]) {
    it(`遺伝子の中心が画面の中心に来て、窓の弧が画面の短い辺に収まる(${vp.width}px。原点またぎの tstD・tstG を含む)`, () => {
      for (const { ring, g } of cases) {
        const cam = viewForGene(ring, g.position, vp);
        const L = ring.length!;
        const mid = angleToPoint(ring.cx, ring.cy, ring.r, spanArc(g.position, L).mid);
        const c = worldToScreen(cam, mid);
        expect(c.x).toBeCloseTo(vp.width / 2, 6);
        expect(c.y).toBeCloseTo(vp.height / 2, 6);
        const arcPx = (geneWindowBp(g.position, L) / L) * TAU * ring.r * cam.k;
        expect(arcPx).toBeCloseTo(Math.min(vp.width, vp.height) - VIEW.genePadding * 2, 6);
        // 遺伝子の両端が画面に入っている
        for (const a of [spanArc(g.position, L).start, spanArc(g.position, L).end]) {
          const p = worldToScreen(cam, angleToPoint(ring.cx, ring.cy, ring.r, a));
          expect(p.x).toBeGreaterThan(0);
          expect(p.x).toBeLessThan(vp.width);
          expect(p.y).toBeGreaterThan(0);
          expect(p.y).toBeLessThan(vp.height);
        }
      }
    });
  }
});

describe("まとまりのラベルを押したときの視点", () => {
  it("lacY・lacZ・lacI の目盛りの間が 16px 以上になり、3つとも画面に入る", () => {
    const ring = ringOf(mg, MG_CHR);
    const lac = real.store.all(MG_CHR).filter((g) => g.symbol.startsWith("lac"));
    expect(lac).toHaveLength(3);
    const cam = viewForGroup(
      ring,
      lac.map((g) => g.position),
      DESKTOP,
    );
    const pts = lac.map((g) =>
      worldToScreen(cam, angleToPoint(ring.cx, ring.cy, ring.r, spanArc(g.position, ring.length!).mid)),
    );
    for (let i = 1; i < pts.length; i++)
      expect(Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y)).toBeGreaterThanOrEqual(15.9);
    for (const p of pts) {
      expect(p.x).toBeGreaterThan(0);
      expect(p.x).toBeLessThan(DESKTOP.width);
    }
  });

  it("原点をまたぐまとまり(tstD・tstA・tstB・tstC)でも、中心が画面の近くに来る", () => {
    const ring = ringOf(fb, FICT_CHR);
    const all = fict.store.all(FICT_CHR);
    const order = ["tstD", "tstA", "tstB", "tstC"].map((s) => all.find((g) => g.symbol === s)!);
    const cam = viewForGroup(
      ring,
      order.map((g) => g.position),
      DESKTOP,
    );
    const center = screenToWorld(cam, { x: DESKTOP.width / 2, y: DESKTOP.height / 2 });
    // 中心は環の真上(原点)の近く
    const top = angleToPoint(ring.cx, ring.cy, ring.r, 0);
    expect(Math.hypot(center.x - top.x, center.y - top.y)).toBeLessThan(ring.r * 0.02);
  });
});

describe("遺伝子の視点(詳細パネルが覆う分を除く。T6)", () => {
  const ring = ringOf(mg, MG_CHR);
  const lacZ = { start: 363_231, end: 366_305, strand: "-" as const };
  it("遺伝子の中心が、覆われていない部分の中心に来る。窓はその短い辺に収まる", () => {
    for (const [vp, insets] of [
      [DESKTOP, { right: 360, bottom: 0 }],
      [PHONE, { right: 0, bottom: 360 }],
    ] as const) {
      const cam = viewForGene(ring, lacZ, vp, insets);
      const mid = angleToPoint(ring.cx, ring.cy, ring.r, spanArc(lacZ, ring.length!).mid);
      const s = worldToScreen(cam, mid);
      expect(s.x).toBeCloseTo((vp.width - insets.right) / 2, 6);
      expect(s.y).toBeCloseTo((vp.height - insets.bottom) / 2, 6);
      const windowPx = (geneWindowBp(lacZ, ring.length!) / ring.length!) * TAU * ring.r * cam.k;
      const short = Math.min(vp.width - insets.right, vp.height - insets.bottom);
      expect(windowPx).toBeCloseTo(short - VIEW.genePadding * 2, 6);
    }
  });

  it("覆う分がなければ今までと同じ", () => {
    expect(viewForGene(ring, lacZ, DESKTOP, { right: 0, bottom: 0 })).toEqual(viewForGene(ring, lacZ, DESKTOP));
  });
});

describe("ヒットに合わせる視点(F-05、DESIGN.md 4.6.5)", () => {
  const ring = ringOf(mg, MG_CHR);
  const L = ring.length!;
  const pos = (start: number, end: number) => ({ start, end, strand: "+" as const });
  /** 画面の中心にある角度 */
  const centerAngle = (cam: { x: number; y: number; k: number }, vp: { width: number; height: number }) => {
    const c = screenToWorld(cam, { x: vp.width / 2, y: vp.height / 2 });
    return (Math.atan2(c.x - ring.cx, -(c.y - ring.cy)) + TAU) % TAU;
  };
  const angle = (bp: number) => ((bp - 1) / L) * TAU;

  it("ヒットがなければ null", () => {
    expect(viewForHits(ring, [], DESKTOP)).toBeNull();
  });

  it("ヒットが1個なら、遺伝子の視点と同じ", () => {
    const p = pos(363231, 366305);
    expect(viewForHits(ring, [p], DESKTOP)).toEqual(viewForGene(ring, p, DESKTOP));
  });

  it("いちばん長い間を除いた最小の弧の真ん中が、画面の中心に来る(余白を足しても画面に収まる)", () => {
    const hits = [pos(100_000, 101_000), pos(200_000, 201_000), pos(300_000, 301_000)];
    const cam = viewForHits(ring, hits, DESKTOP)!;
    expect(centerAngle(cam, DESKTOP)).toBeCloseTo((angle(100_000) + angle(301_001)) / 2, 4);
    for (const h of hits) {
      const p = worldToScreen(cam, angleToPoint(ring.cx, ring.cy, ring.r, spanArc(h, L).mid));
      expect(p.x).toBeGreaterThan(0);
      expect(p.x).toBeLessThan(DESKTOP.width);
      expect(p.y).toBeGreaterThan(0);
      expect(p.y).toBeLessThan(DESKTOP.height);
    }
  });

  it("最小の弧が原点をまたぐ場合: 弧の真ん中は原点の近く", () => {
    const hits = [pos(10_000, 11_000), pos(L - 50_000, L - 49_000)];
    const cam = viewForHits(ring, hits, DESKTOP)!;
    const mid = centerAngle(cam, DESKTOP);
    const expected = (angle(L - 50_000) + (angle(11_001) + TAU)) / 2 - TAU;
    expect(Math.abs(((mid - expected + TAU / 2) % TAU) - TAU / 2)).toBeLessThan(1e-4);
  });

  it(`弧が ${Math.round((HITS_VIEW.maxArc / TAU) * 360)}° を超えると null(株の視点にする)`, () => {
    const hits = [
      pos(1, 1000),
      pos(Math.round(L / 3), Math.round(L / 3) + 1000),
      pos(Math.round((2 * L) / 3), Math.round((2 * L) / 3) + 1000),
    ];
    expect(viewForHits(ring, hits, DESKTOP)).toBeNull();
  });

  it("重なり合う遺伝子があっても、ほぼ一周の間と数えない(全ゲノムに散らばるヒットは株の視点。P5-1b の修正)", () => {
    const hits = [
      pos(1_000, 3_000),
      pos(2_500, 4_000), // 前の遺伝子と重なる
      pos(Math.round(L / 3), Math.round(L / 3) + 1000),
      pos(Math.round((2 * L) / 3), Math.round((2 * L) / 3) + 1000),
    ];
    expect(viewForHits(ring, hits, DESKTOP)).toBeNull();
    // 重なる2つだけなら、その2つに寄る
    const two = viewForHits(ring, hits.slice(0, 2), DESKTOP)!;
    expect(centerAngle(two, DESKTOP)).toBeCloseTo((angle(1_000) + angle(4_001)) / 2, 3);
  });

  it("近い2つでも、遺伝子の窓の最小(3 kbp)より寄りすぎない", () => {
    const cam = viewForHits(ring, [pos(5000, 5100), pos(5200, 5300)], DESKTOP)!;
    const gene = viewForGene(ring, pos(5000, 5100), DESKTOP);
    expect(cam.k).toBeLessThanOrEqual(gene.k * 1.0001);
  });
});

describe("見える範囲(タグの一覧を避ける。F-05 の修正)", () => {
  const SIZES = [
    { vp: { width: 800, height: 445 }, insets: { left: 318 } },
    { vp: { width: 412, height: 839 }, insets: { bottom: 368 } },
    { vp: { width: 812, height: 375 }, insets: { left: 318 } },
    { vp: { width: 667, height: 375 }, insets: { left: 318 } },
    { vp: { width: 500, height: 900 }, insets: { bottom: 368 } },
  ];
  const inside = (p: { x: number; y: number }, vp: { width: number; height: number }, ins: Insets) =>
    p.x >= (ins.left ?? 0) &&
    p.x <= vp.width - (ins.right ?? 0) &&
    p.y >= (ins.top ?? 0) &&
    p.y <= vp.height - (ins.bottom ?? 0);

  for (const { vp, insets } of SIZES) {
    it(`株の視点の環すべてが見える範囲に入る(${vp.width}×${vp.height})`, () => {
      for (const b of [mg, fb]) {
        const cam = viewForStrain(b, vp, insets);
        const box = ringsBounds(b.rings);
        expect(inside(worldToScreen(cam, { x: box.x, y: box.y }), vp, insets)).toBe(true);
        expect(inside(worldToScreen(cam, { x: box.x + box.width, y: box.y + box.height }), vp, insets)).toBe(true);
      }
    });

    it(`ヒットの視点のヒットが見える範囲に入る(${vp.width}×${vp.height})`, () => {
      const ring = ringOf(mg, MG_CHR);
      const hits = [100_000, 200_000, 300_000].map((s) => ({ start: s, end: s + 1000, strand: "+" as const }));
      const cam = viewForHits(ring, hits, vp, insets)!;
      for (const h of hits) {
        const p = worldToScreen(cam, angleToPoint(ring.cx, ring.cy, ring.r, spanArc(h, ring.length!).mid));
        expect(inside(p, vp, insets)).toBe(true);
      }
    });
  }

  it("覆う分がなければ、今までと同じ", () => {
    expect(viewForStrain(mg, DESKTOP, {})).toEqual(viewForStrain(mg, DESKTOP));
  });
});

describe("viewForList: 左上の部品を避ける(P5-1、スマートフォン横)", () => {
  const world = { x: -500, y: -150, width: 1000, height: 300 };
  it("部品にかからなければ、画面の真ん中に置く(今までどおり)", () => {
    const vp = { width: 1280, height: 800 };
    const plain = viewForList(world, vp);
    expect(viewForList(world, vp, [{ x: 16, y: 16, width: 180, height: 90 }])).toEqual(plain);
  });
  it("かかるときは、部品の下に収める", () => {
    const vp = { width: 800, height: 360 };
    const avoid = [{ x: 8, y: 8, width: 150, height: 90 }];
    const cam = viewForList(world, vp, avoid);
    const top = worldToScreen(cam, { x: world.x, y: world.y }).y;
    const bottom = worldToScreen(cam, { x: world.x, y: world.y + world.height }).y;
    expect(top).toBeGreaterThanOrEqual(98 + 32 - 1e-6);
    expect(bottom).toBeLessThanOrEqual(360 - 32 + 1e-6);
    expect(cam.k).toBeLessThan(viewForList(world, vp).k);
  });
});
