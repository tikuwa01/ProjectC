// 体に沿う環(段階 (2))の描画・当たり判定・ラベル・縮尺の単体テスト(docs/DESIGN.md 2.6)。
import { describe, expect, it } from "vitest";
import { viewForGene, viewForStrain } from "../focus/viewFor";
import { shapesData } from "../model/fixtures.test-util";
import { createGeneStore } from "../model/geneStore";
import { type BacteriumLayout, layoutList, type RingLayout } from "../model/layout";
import { HALO } from "../model/shapes";
import { type Camera, screenToWorld, worldToScreen } from "./camera";
import { drawScene, viewingDistance } from "./drawScene";
import { bacteriumAt, markAt, pointInBody } from "./hitTest";
import {
  boxHitsBand,
  type LabelCandidateBase,
  pointInPolygon,
  polylinesCross,
  resolveLabels,
  segmentHitsBox,
  segmentsCross,
} from "./labels";
import { clipPolygon, clipRect } from "./screenGeometry";
import { CircleTrack, PathTrack, screenTrack, worldTrack } from "./track";

const PHONE = { width: 390, height: 844 };
const PC = { width: 1280, height: 800 };

/** 何も描かないキャンバス(文字の幅だけ、1文字 7px で返す) */
function stubCtx(): CanvasRenderingContext2D {
  const target: Record<string, unknown> = {
    measureText: (text: string) => ({ width: [...text].length * 7 }),
  };
  return new Proxy(target, {
    get: (t, k) => (k in t ? t[k as string] : () => {}),
    set: (t, k, v) => {
      t[k as string] = v;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

const data = shapesData();
const list = layoutList(data.strains);
const byId = (id: string) => list.find((b) => b.strainId === `test-fictional-shape-${id}`)!;
const store = () => {
  const s = createGeneStore(data.strains.flatMap((x) => x.replicons));
  s.add(data.genes);
  return s;
};

describe("PathTrack にカメラをかける(withCamera)と、写した点の列で作り直したのと同じ値", () => {
  const ring = byId("v1").rings[0]!;
  const cams: Camera[] = [
    { x: 13.5, y: -220.25, k: 1.7 },
    { x: -48_000, y: 9_100, k: 230 },
  ];
  for (const cam of cams)
    it(`k = ${cam.k}`, () => {
      const fast = screenTrack(ring, cam) as PathTrack;
      const slow = new PathTrack(ring.path!.map((p) => worldToScreen(cam, p)));
      const tol = 1e-6 * cam.k;
      expect(fast.r).toBeCloseTo(slow.r, 6);
      for (let a = -0.2; a < 7; a += 0.137)
        for (const h of [slow.r - 20, slow.r, slow.r + 31]) {
          expect(Math.abs(fast.pointX(a, h) - slow.pointX(a, h))).toBeLessThan(tol);
          expect(Math.abs(fast.pointY(a, h) - slow.pointY(a, h))).toBeLessThan(tol);
          expect(fast.normalAngle(a)).toBeCloseTo(slow.normalAngle(a), 9);
        }
      for (const p of [{ x: 100, y: 200 }, { x: -30, y: 900 }, fast.point(2, fast.r + 5)]) {
        const f = fast.nearest(p);
        const s = slow.nearest(p);
        expect(f.a).toBeCloseTo(s.a, 6);
        expect(f.h).toBeCloseTo(s.h, 3);
        // 同じ点をもう一度聞いても同じ答え(覚えておいた答え)
        expect(fast.nearest({ ...p })).toEqual(f);
      }
      const fb = fast.bounds();
      const sb = slow.bounds();
      expect(fb.x).toBeCloseTo(sb.x, 3);
      expect(fb.width).toBeCloseTo(sb.width, 3);
      expect(fast.anchor.x).toBeCloseTo(slow.anchor.x, 3);
      expect(fast.visibleRange(PHONE, 300)).toEqual(slow.visibleRange(PHONE, 300));
      expect(fast.onScreen(PHONE)).toBe(slow.onScreen(PHONE));
      const fo = fast.offset(fast.r + 12);
      const so = slow.offset(slow.r + 12);
      expect(Math.abs(fo[77]!.x - so[77]!.x)).toBeLessThan(tol);
    });

  it("ワールドのトラックは点の列ごとに1つだけ作る", () => {
    expect(worldTrack(ring)).toBe(worldTrack(ring));
    expect(worldTrack({ ...ring })).toBe(worldTrack(ring));
  });
});

describe("縮尺バーの「見ている環」(viewingDistance)", () => {
  it("円は今までの式(中心までの距離 − 半径、中は 0)", () => {
    const t = new CircleTrack(100, 100, 50);
    expect(viewingDistance(t, { x: 100, y: 120 })).toBe(0);
    expect(viewingDistance(t, { x: 200, y: 100 })).toBe(50);
  });
  it("体に沿う環は線までの距離(中は 0)。端の丸みに寄ると、隣のプラスミドより染色体が近い", () => {
    const v3 = byId("v3");
    const chr = v3.rings[0]!;
    const cam0 = viewForStrain(v3, PHONE);
    const t0 = screenTrack(chr, cam0);
    expect(viewingDistance(t0, t0.anchor)).toBe(0);
    // 染色体の右の端の丸みの上の遺伝子の視点(試作で「200 bp(pF1a)」と出た場面)
    const capA = chr.path!.reduce(
      (best, p, i) => (p.x > best.x ? { x: p.x, a: (i / chr.path!.length) * Math.PI * 2 } : best),
      { x: -Infinity, a: 0 },
    ).a;
    const bp = Math.round((capA / (Math.PI * 2)) * chr.length!);
    const cam = viewForGene(chr, { start: bp, end: bp + 900, strand: "+" }, PHONE);
    const center = { x: PHONE.width / 2, y: PHONE.height / 2 };
    const dChr = viewingDistance(screenTrack(chr, cam), center);
    for (const p of v3.rings.slice(1)) {
      expect(dChr).toBeLessThan(viewingDistance(screenTrack(p, cam), center));
    }
    expect(dChr).toBeLessThan(5);
  });
});

describe("当たり判定: 体の輪郭と座布団", () => {
  it("弧菌はくぼみ(輪郭の外)を押しても当たらない。体の中は当たる", () => {
    const v1 = byId("v1");
    const top = { x: v1.body.x + v1.body.width / 2, y: v1.body.y + 4 };
    expect(pointInBody(top, v1.body)).toBe(false);
    expect(pointInBody(v1.rings[0]!.path![0]!, v1.body)).toBe(true);
    expect(bacteriumAt(list, v1.rings[0]!.path![0]!)).toBe(v1);
  });
  it("らせん菌は、体の輪郭の外でも座布団の中なら当たる", () => {
    const s1 = byId("s1");
    const halo = s1.body.halo![0]!;
    // 座布団の縁の近くで、体の輪郭の外の点を探す
    let hit: { x: number; y: number } | null = null;
    for (let k = 0; k < 360 && !hit; k++) {
      const a = (k / 360) * Math.PI * 2;
      const p = { x: halo.cx + Math.cos(a) * halo.r * 0.99, y: halo.cy + Math.sin(a) * halo.r * 0.99 };
      if (!pointInPolygon(p, s1.body.outline!)) hit = p;
    }
    expect(hit).not.toBeNull();
    expect(pointInBody(hit!, s1.body)).toBe(true);
    expect(halo.r).toBeCloseTo(s1.rings[0]!.r * HALO.factor, 9);
  });
});

describe("引き出し線どうしの交差(体に沿う環の候補だけ)", () => {
  it("segmentsCross・polylinesCross", () => {
    expect(segmentsCross({ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }, { x: 10, y: 0 })).toBe(true);
    expect(segmentsCross({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 5 })).toBe(false);
    expect(
      polylinesCross(
        [
          { x: 0, y: 0 },
          { x: 5, y: 0 },
          { x: 5, y: 10 },
        ],
        [
          { x: 0, y: 5 },
          { x: 10, y: 5 },
        ],
      ),
    ).toBe(true);
  });
  it("noLineCross の候補は、先に置いた線と交わる置き方を採らない。付けない候補(円)は今までどおり", () => {
    const box = (x: number, y: number) => ({ x, y, width: 20, height: 10 });
    // 先に置く: (0,0) → (10,0) → (100,100)
    const first: LabelCandidateBase<string> = {
      priority: 2,
      order: 0,
      must: false,
      leaderStart: { x: 0, y: 0 },
      elbow: { x: 10, y: 0 },
      options: [{ box: box(100, 100), value: "a", anchor: { x: 100, y: 100 } }],
    };
    const crossing = { box: box(160, 20), value: "b-cross", anchor: { x: 160, y: 20 } };
    const clear = { box: box(160, 300), value: "b-clear", anchor: { x: 160, y: 300 } };
    const second = (noLineCross: boolean): LabelCandidateBase<string> => ({
      priority: 2,
      order: 1,
      must: false,
      leaderStart: { x: 60, y: 120 },
      elbow: { x: 60, y: 110 },
      options: [crossing, clear],
      ...(noLineCross ? { noLineCross } : {}),
    });
    const vp = { width: 1000, height: 1000 };
    expect(resolveLabels([first, second(true)], [], vp)[1]!.value).toBe("b-clear");
    expect(resolveLabels([first, second(false)], [], vp)[1]!.value).toBe("b-cross");
  });
});

describe("体に沿う環のラベルの重ね出し(段階 (2))", () => {
  const box = (x: number, y: number) => ({ x, y, width: 20, height: 10 });
  const vp = { width: 1000, height: 1000 };
  const blocker: LabelCandidateBase<string> = {
    priority: 4,
    order: 0,
    must: true,
    fallback: "clear",
    options: [{ box: box(100, 100), value: "a", anchor: { x: 100, y: 105 } }],
    elbow: { x: 60, y: 105 },
  };
  const hit = (noLineCross: boolean, fallback: "clear" | "force"): LabelCandidateBase<string> => ({
    priority: 4,
    order: 1,
    must: true,
    fallback,
    elbow: { x: 60, y: 140 },
    // 置き方は1つだけで、先に置いた箱に重なる
    options: [{ box: box(105, 102), value: "b", anchor: { x: 105, y: 107 } }],
    ...(noLineCross ? { noLineCross } : {}),
  });
  it("ヒット(clear)は、置けなければ出さない(円の環の候補は今までどおり重ねて出す)", () => {
    expect(resolveLabels([blocker, hit(true, "clear")], [], vp)[1]).toBeNull();
    expect(resolveLabels([blocker, hit(false, "clear")], [], vp)[1]?.value).toBe("b");
  });
  it("注目中など(force)は、体に沿う環でも必ず出す", () => {
    expect(resolveLabels([blocker, hit(true, "force")], [], vp)[1]?.value).toBe("b");
  });
  it("引き出し線の始まり → 折れ目 の部分も、先に置いた箱を横切る置き方は採らない", () => {
    const first: LabelCandidateBase<string> = {
      priority: 2,
      order: 0,
      must: false,
      options: [{ box: box(40, 50), value: "a", anchor: { x: 40, y: 55 } }],
    };
    const second: LabelCandidateBase<string> = {
      priority: 2,
      order: 1,
      must: false,
      noLineCross: true,
      // 始まり(50, 80) → 折れ目(50, 40) が、先に置いた箱(40〜60, 50〜60)を縦に横切る
      leaderStart: { x: 50, y: 80 },
      elbow: { x: 50, y: 40 },
      options: [{ box: box(50, 20), value: "b", anchor: { x: 50, y: 30 } }],
    };
    expect(resolveLabels([first, second], [], vp)[1]).toBeNull();
    expect(resolveLabels([first, { ...second, noLineCross: undefined }], [], vp)[1]?.value).toBe("b");
  });
});

describe("帯の障害物の判定(まとまりごとに飛ばす速い形)", () => {
  it("すべての辺を見る素直な判定と、同じ答えを返す", () => {
    const v1 = byId("v1");
    const t = screenTrack(v1.rings[0]!, viewForStrain(v1, PHONE)) as PathTrack;
    const band = t.obstacle(t.r - 12, t.r + 12);
    if (band.kind !== "band") throw new Error("band ではない");
    const slow = (b: { x: number; y: number; width: number; height: number }) => {
      const cross = (poly: readonly { x: number; y: number }[]) =>
        poly.some((p, i) => segmentHitsBox(p, poly[(i + 1) % poly.length]!, b));
      if (cross(band.outer) || (band.inner && cross(band.inner))) return true;
      const c = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
      return pointInPolygon(c, band.outer) && !(band.inner && pointInPolygon(c, band.inner));
    };
    let seed = 7;
    const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    let hits = 0;
    for (let k = 0; k < 3000; k++) {
      const b = { x: rnd() * 420 - 15, y: rnd() * 880 - 20, width: 10 + rnd() * 70, height: 16 };
      const got = boxHitsBand(b, band);
      expect(got).toBe(slow(b));
      if (got) hits++;
    }
    expect(hits).toBeGreaterThan(50);
  });
});

describe("clipPolygon は凸でない形(弧菌の体)でも塗りが正しい", () => {
  it("画面で切ったあとの多角形の中 = 元の多角形の中 かつ 画面の中", () => {
    const v1 = byId("v1");
    const cam = viewForStrain(v1, PHONE);
    // 体の半分ほどが画面の外に出るまで右へずらす
    const shifted = { ...cam, x: cam.x + PHONE.width * 0.6 };
    const poly = v1.body.outline!.map((p) => worldToScreen(shifted, p));
    const rect = clipRect(PHONE.width, PHONE.height);
    const clipped = clipPolygon(poly, rect);
    let checked = 0;
    for (let x = -50; x < PHONE.width + 50; x += 7)
      for (let y = 0; y < PHONE.height; y += 7) {
        const p = { x, y };
        const inRect = x >= rect.minX && x <= rect.maxX && y >= rect.minY && y <= rect.maxY;
        if (!inRect) continue;
        expect(pointInPolygon(p, clipped)).toBe(pointInPolygon(p, poly));
        checked++;
      }
    expect(checked).toBeGreaterThan(1000);
  });
});

describe("drawScene: 弧菌の株の視点", () => {
  // L1 では絞り込みがないと遺伝子を描かない(P5-1b)。架空の株の遺伝子をすべてヒットにする(e2e の 40 ヒットと同じ)
  const search = new Set(data.genes.map((g) => g.id));
  const scene = (bacteria: BacteriumLayout[]) => ({ bacteria, strains: data.strains, genes: store(), search });

  it("ラベルの引き出し線は体に沿う環のラベルだけに付き、どれも交わらない。縮尺は染色体", () => {
    const v1 = byId("v1");
    for (const vp of [PHONE, PC]) {
      const info = drawScene(stubCtx(), scene(list), viewForStrain(v1, vp), vp);
      const own = info.labels.filter((l) => l.repliconId.startsWith("test-fictional-shape-v1:chr"));
      expect(own.length).toBeGreaterThan(0);
      expect(own.every((l) => l.leader && l.leader.length === 3)).toBe(true);
      const leaders = own.map((l) => l.leader!);
      for (let i = 0; i < leaders.length; i++)
        for (let j = i + 1; j < leaders.length; j++) expect(polylinesCross(leaders[i]!, leaders[j]!)).toBe(false);
      expect(info.scaleBar?.ringName).toBe("染色体");
    }
  });

  it("円の環の株(桿菌)のラベルには引き出し線の属性が付かない", () => {
    const r1 = byId("r1");
    const info = drawScene(stubCtx(), scene(list), viewForStrain(r1, PC), PC);
    const own = info.labels.filter((l) => l.repliconId.startsWith("test-fictional-shape-r1"));
    expect(own.length).toBeGreaterThan(0);
    expect(own.every((l) => l.leader === undefined)).toBe(true);
  });

  it("1つの体に体に沿う環が2つあっても、描画・ラベル・目盛りの当たり判定が動く(2本の染色体の余地)", () => {
    const v1 = byId("v1");
    const chr = v1.rings[0]!;
    // 同じ閉曲線を小さくして、2本目の環にする(読み込みは受け付けない。関数が動くことだけ)。
    // 遺伝子のある染色体を小さい方(2本目)に、大きい方はプラスミドの名前で置く
    const first: RingLayout = {
      ...chr,
      repliconId: "test-fictional-shape-v1:p1",
      kind: "plasmid",
      name: "p1",
      length: 60000,
    };
    const second: RingLayout = {
      ...chr,
      path: chr.path!.map((p) => ({ x: chr.cx + (p.x - chr.cx) * 0.5, y: chr.cy + (p.y - chr.cy) * 0.5 })),
      r: chr.r * 0.5,
    };
    const two: BacteriumLayout = { ...v1, rings: [first, second] };
    const cam = viewForStrain(two, PC);
    const info = drawScene(stubCtx(), scene([two]), cam, PC);
    expect(info.marks.some((m) => m.repliconId === second.repliconId)).toBe(true);
    const m = info.marks.find((x) => x.repliconId === second.repliconId)!;
    const p = m.track!.point((m.a0 + m.a1) / 2, (m.r0 + m.r1) / 2);
    expect(markAt(info.marks, p, 4)?.repliconId).toBe(second.repliconId);
    expect(bacteriumAt([two], screenToWorld(cam, p))).toBe(two);
  });
});
