// 第2段: 画面の上でまとめて置く(DESIGN.md 4.4、P4 タスクB)
import { describe, expect, it } from "vitest";
import {
  boxHitsRing,
  type LabelCandidateBase,
  type Obstacle,
  resolveLabels,
  type ScreenBox,
  segmentHitsBox,
} from "./labels";

const VP = { width: 400, height: 300 };
const at = (x: number, y: number, width = 40, height = 16): ScreenBox => ({ x, y, width, height });
const cand = (
  options: ScreenBox[],
  o: Partial<LabelCandidateBase<string>> & { name?: string } = {},
): LabelCandidateBase<string> => ({
  priority: o.priority ?? 1,
  order: o.order ?? 0,
  must: o.must ?? false,
  fallback: o.fallback,
  options: options.map((box, i) => ({ box, value: `${o.name ?? "x"}${i}` })),
});

describe("boxHitsRing", () => {
  it("円環の内側の空いた所・外側は当たらず、線の上は当たる", () => {
    const ring = { cx: 100, cy: 100, r0: 45, r1: 55 };
    expect(boxHitsRing(at(90, 92, 20, 16), ring)).toBe(false); // 中心
    expect(boxHitsRing(at(140, 92, 20, 16), ring)).toBe(true); // 右の線にかかる
    expect(boxHitsRing(at(170, 92, 20, 16), ring)).toBe(false); // 外
    expect(boxHitsRing(at(90, 92, 20, 16), { ...ring, r0: 0 })).toBe(true); // 円盤なら中心も当たる
  });
});

describe("resolveLabels", () => {
  it("重ならなければ最初の置き方のまま", () => {
    const out = resolveLabels([cand([at(20, 20)], { name: "a" }), cand([at(100, 20)], { name: "b" })], [], VP);
    expect(out.map((p) => p?.value)).toEqual(["a0", "b0"]);
  });

  it("先に置いたラベル・障害物と重なる置き方は飛ばし、次を試す", () => {
    const obstacles: Obstacle[] = [{ kind: "rect", x: 200, y: 0, width: 100, height: 60 }];
    const out = resolveLabels(
      [
        cand([at(20, 20)], { name: "a", order: 0 }),
        cand([at(30, 25), at(30, 60)], { name: "b", order: 1 }),
        cand([at(220, 20), at(220, 80)], { name: "c", order: 2 }),
      ],
      obstacles,
      VP,
    );
    expect(out.map((p) => p?.value)).toEqual(["a0", "b1", "c1"]);
  });

  it("大事な候補が先に場所を取り、置けない大事でない候補は出さない", () => {
    const out = resolveLabels(
      [
        cand([at(20, 20)], { name: "neighbor", priority: 0, order: 0 }),
        cand([at(25, 22)], { name: "hit", priority: 2, order: 1 }),
      ],
      [],
      VP,
    );
    expect(out.map((p) => p?.value ?? null)).toEqual([null, "hit0"]);
  });

  it("must の候補は、置けなくても最初の置き方で出す(重なってよい)", () => {
    const obstacles: Obstacle[] = [{ kind: "rect", x: 0, y: 0, width: 400, height: 300 }];
    const out = resolveLabels([cand([at(20, 20), at(60, 60)], { must: true, name: "focus" })], obstacles, VP);
    expect(out[0]?.value).toBe("focus0");
  });

  it("ヒット(fallback clear)は、置けなければ、画面の中で部品・文字にかからない置き方を重ねて出す。なければ出さない", () => {
    const button: Obstacle = { kind: "rect", x: 0, y: 0, width: 100, height: 40 };
    const ring: Obstacle = { kind: "ring", cx: 200, cy: 150, r0: 0, r1: 400 };
    const out = resolveLabels(
      [
        cand([at(20, 20), at(-30, 60), at(120, 60)], { name: "hit", must: true, fallback: "clear" }),
        cand([at(20, 20), at(380, 60)], { name: "lost", must: true, fallback: "clear", order: 1 }),
        cand([at(20, 20)], { name: "focus", must: true, priority: 3 }),
      ],
      // 円環はどこにでもかかる(重なってよい)。左上のボタンにかかる形と、画面の外の形は採らない
      [button, ring],
      VP,
    );
    expect(out.map((p) => p?.value ?? null)).toEqual(["hit2", null, "focus0"]);
  });

  it("画面の端(左右 8px)からはみ出す置き方は採らない", () => {
    const out = resolveLabels([cand([at(-10, 20), at(4, 40), at(370, 40), at(352, 40)], { name: "e" })], [], VP);
    expect(out[0]?.value).toBe("e3");
  });

  it("円環の障害物(ほかの環の線)を避ける", () => {
    const obstacles: Obstacle[] = [{ kind: "ring", cx: 200, cy: 150, r0: 52, r1: 68 }];
    const out = resolveLabels([cand([at(240, 142), at(280, 142)], { name: "r" })], obstacles, VP);
    expect(out[0]?.value).toBe("r1");
  });

  it("結果のラベルどうしは重ならない(must を除く)", () => {
    // 同じ場所に 30 個: 置けるのは、ずらした置き方の分だけ
    const list = Array.from({ length: 30 }, (_, i) =>
      cand([at(100, 100), at(100, 120), at(100, 140), at(100, 160)], { order: i, name: `g${i}` }),
    );
    const out = resolveLabels(list, [], VP).filter((p) => p !== null);
    expect(out).toHaveLength(4);
    for (let i = 0; i < out.length; i++)
      for (let j = i + 1; j < out.length; j++) {
        const a = out[i]!.box;
        const b = out[j]!.box;
        expect(a.y + a.height <= b.y || b.y + b.height <= a.y).toBe(true);
      }
  });
});

describe("引き出し線(2026-12-08)", () => {
  const P = (x: number, y: number) => ({ x, y });
  /** 線つきの候補: 置き方ごとに、折れ目 (10, 150) から箱の左の真ん中へ結ぶ線 */
  const leader = (boxes: ScreenBox[], o: Partial<LabelCandidateBase<string>> & { name?: string } = {}) => {
    const c = cand(boxes, o);
    return {
      ...c,
      elbow: P(10, 150),
      options: c.options.map((opt) => ({ ...opt, anchor: P(opt.box.x, opt.box.y + opt.box.height / 2) })),
    };
  };

  it("segmentHitsBox: 横切る・中で終わるは当たり。外を通る・縁に触れるだけは当たらない", () => {
    const b = at(100, 100, 40, 20);
    expect(segmentHitsBox(P(50, 110), P(200, 110), b)).toBe(true); // 横切る
    expect(segmentHitsBox(P(50, 110), P(120, 110), b)).toBe(true); // 中で終わる
    expect(segmentHitsBox(P(50, 50), P(200, 60), b)).toBe(false); // 上を通る
    expect(segmentHitsBox(P(50, 110), P(100, 110), b)).toBe(false); // 左の縁に触れるだけ(自分の箱へ結ぶ線)
    expect(segmentHitsBox(P(120, 50), P(120, 300), b)).toBe(true); // 縦に横切る
  });

  it("線が矩形の障害物(注記の文字など)を横切る置き方は採らず、次を試す", () => {
    const note: Obstacle = { kind: "rect", x: 100, y: 140, width: 60, height: 20 };
    const out = resolveLabels([leader([at(200, 142), at(200, 60)], { name: "a" })], [note], VP);
    expect(out[0]?.value).toBe("a1");
  });

  it("線が先に置いたラベルの箱を横切る置き方も、先に置いた線を箱が横切る置き方も採らない", () => {
    const first = cand([at(100, 142)], { name: "n", priority: 2 });
    const out = resolveLabels([first, leader([at(200, 142), at(200, 60)], { name: "a" })], [], VP);
    expect(out.map((p) => p?.value)).toEqual(["n0", "a1"]);
    // 先に置いた線(10,150 → 200,151)を、あとの箱が横切る
    const out2 = resolveLabels(
      [leader([at(200, 142)], { name: "a", priority: 2 }), cand([at(100, 142), at(100, 200)], { name: "b" })],
      [],
      VP,
    );
    expect(out2.map((p) => p?.value)).toEqual(["a0", "b1"]);
  });

  it("画面の部品(ui)は、箱は避けるが線の判定には使わない(線は部品の下に隠れるだけ)", () => {
    const button: Obstacle = { kind: "rect", ui: true, x: 100, y: 140, width: 60, height: 20 };
    const out = resolveLabels([leader([at(200, 142)], { name: "a" })], [button], VP);
    expect(out[0]?.value).toBe("a0");
  });

  it("注目中(force)は、線の条件だけを外して置ける所があればそこへ出す", () => {
    const note: Obstacle = { kind: "rect", x: 100, y: 140, width: 60, height: 20 };
    const out = resolveLabels(
      [leader([at(100, 145), at(200, 142)], { name: "f", must: true, fallback: "force" })],
      [note],
      VP,
    );
    expect(out[0]?.value).toBe("f1");
  });

  it("ヒット(clear)も、線が障害物を横切るなら出さない。注目中(force)は出す", () => {
    const note: Obstacle = { kind: "rect", x: 100, y: 140, width: 60, height: 20 };
    const out = resolveLabels(
      [
        leader([at(200, 142)], { name: "h", must: true, fallback: "clear" }),
        leader([at(200, 142)], { name: "f", must: true, fallback: "force" }),
      ],
      [note],
      VP,
    );
    expect(out.map((p) => p?.value ?? null)).toEqual([null, "f0"]);
  });
});

describe("hasGeneName(ラベルの大事さ。遺伝子名があるか)", () => {
  it("遺伝子名が遺伝子の番号と同じ・空なら、名前がない", async () => {
    const { hasGeneName } = await import("./drawGenes");
    const g = (symbol: string, locusTag: string | null) => ({ symbol, locusTag }) as Parameters<typeof hasGeneName>[0];
    expect(hasGeneName(g("psbA", "slr1311"))).toBe(true);
    expect(hasGeneName(g("slr0612", "slr0612"))).toBe(false);
    expect(hasGeneName(g("", "b0001"))).toBe(false);
    expect(hasGeneName(g("visA", null))).toBe(true);
  });
});
