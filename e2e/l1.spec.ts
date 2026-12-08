// 株のレベル(L1)の画面のテスト(PLAN.md P2 T4)。パソコンとスマートフォンの両方で流す。
// 遺伝子の目盛りとラベル、「この株にはプラスミドなし」(F-04)、縮尺バー、架空のプラスミド2本(テスト専用ページ)。
// P5-1b から、株の視点ではタグか「探す」で選んだ遺伝子だけを描く(初期データも特別扱いしない)。

import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import {
  HARNESS,
  hiddenLabelSymbols,
  labels as allLabels,
  type LabelInfo,
  markIds,
  MG,
  open as openPage,
  pixel as pixelAt,
  showBySearch,
} from "./helpers.js";

const FICT = "test-fictional-plasmid-strain";
/** 名前の重ならない、少なめのタグ(ラクトース・ガラクトース・アラビノース・DNAトポロジー) */
const FEW_TAGS = ["lactose-catabolism", "galactose-metabolism", "arabinose-metabolism", "dna-topology"];
const MG_INDEX = (JSON.parse(readFileSync(`public/tags/${MG}.json`, "utf8")) as { tags: Record<string, string[]> })
  .tags;

interface Ring {
  id: string;
  cx: number;
  cy: number;
  r: number;
}

type Label = Omit<LabelInfo, "box"> & { box: { x: number; y: number; w: number; h: number } };

const open = async (page: Page, url = "/") => (await openPage(page, url)).errors;
const labels = (page: Page): Promise<Label[]> => allLabels(page);
const pixel = (page: Page, x: number, y: number) => pixelAt(page, x, y);

async function rings(page: Page, strain: string): Promise<Ring[]> {
  const s = await page.locator(`li[data-strain="${strain}"]`).evaluate((li: HTMLElement) => li.dataset.rings ?? "");
  return s.split(";").map((part) => {
    const [id, cx, cy, r] = part.split(",");
    return { id: id!, cx: Number(cx), cy: Number(cy), r: Number(r) };
  });
}

/** 染色体の環を画面の中心へ動かし、半径が画面の短い辺の fraction 倍になるまでホイールで寄る(または引く) */
async function frameChromosome(page: Page, strain: string, fraction: number) {
  const vp = page.viewportSize()!;
  let [chr] = await rings(page, strain);
  await page.mouse.move(chr!.cx, chr!.cy);
  await page.mouse.down();
  await page.mouse.move(vp.width / 2, vp.height / 2, { steps: 5 });
  await page.mouse.up();
  const target = Math.min(vp.width, vp.height) * fraction;
  // 株が増えると一覧の環が小さくなり、寄るのに回数が要る(P5-2 で3株に)
  for (let i = 0; i < 200; i++) {
    [chr] = await rings(page, strain);
    if (Math.abs(chr!.r / target - 1) < 0.08) break;
    await page.mouse.move(Math.round(chr!.cx), Math.round(chr!.cy));
    await page.mouse.wheel(0, chr!.r < target ? -40 : 40);
    await page.waitForTimeout(30);
  }
  [chr] = await rings(page, strain);
  expect(Math.abs(chr!.r / target - 1)).toBeLessThan(0.15);
  return chr!;
}

function overlaps(a: Label["box"], b: Label["box"]): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** 時計回り(上が0)の角度 */
function clockAngle(l: Label): number {
  const x = l.box.x + l.box.w / 2 - l.ringCenter.x;
  const y = l.box.y + l.box.h / 2 - l.ringCenter.y;
  const a = Math.atan2(x, -y);
  return a < 0 ? a + 2 * Math.PI : a;
}

/** 角度の順に並べたラベルが、ゲノム上の順(start)を一周のどこかで切った並びと同じか */
function cyclicOrderMatches(ls: Label[]): boolean {
  const byAngle = [...ls].sort((a, b) => clockAngle(a) - clockAngle(b)).map((l) => l.starts[0]!);
  let descents = 0;
  for (let i = 0; i < byAngle.length; i++) if (byAngle[(i + 1) % byAngle.length]! < byAngle[i]!) descents++;
  return descents <= 1;
}

test("引いた一覧(環の半径が40px未満)では、ラベルと縮尺バーを出さない", async ({ page }) => {
  const errors = await open(page);
  // いちばん引いたところ(一覧に収まる倍率の半分)まで引く
  for (let i = 0; i < 40; i++) {
    const [c] = await rings(page, MG);
    if (c!.r < 40 && i > 5) break;
    await page.mouse.move(640 > page.viewportSize()!.width ? 100 : 400, 300);
    await page.mouse.wheel(0, 200);
    await page.waitForTimeout(30);
  }
  const [chr] = await rings(page, MG);
  expect(chr!.r).toBeLessThan(40);
  await expect(page.locator('[data-testid="gene-labels"] li')).toHaveCount(0);
  await expect(page.getByTestId("scale-bar")).toBeHidden();
  expect(errors).toEqual([]);
});

test("MG1655 の L1: タグのヒットの目盛りとラベル、プラスミドなし(F-04)、縮尺バー", async ({ page }) => {
  const errors = await open(page, `/?tags=${FEW_TAGS.join(",")}`);
  await frameChromosome(page, MG, 0.3);
  await page.waitForTimeout(100);
  const vp = page.viewportSize()!;

  const ls = (await labels(page)).filter((l) => l.replicon === `${MG}:chr`);
  // ヒットの目盛りはすべて地図に出る(数は索引と同じ)。名前は地図か、置けない分も読み上げ用の一覧にある
  const hits = new Set(FEW_TAGS.flatMap((t) => MG_INDEX[t]!));
  expect((await markIds(page)).filter((id) => /^(ncbi:b|init:[^:]+$)/.test(id))).toHaveLength(hits.size);
  const named = new Set([...ls.flatMap((l) => l.symbols), ...(await hiddenLabelSymbols(page))]);
  expect(named.size).toBeGreaterThanOrEqual(hits.size);
  // 置いた名前は、少なくとも半分以上
  expect(ls.reduce((n, l) => n + l.symbols.length, 0)).toBeGreaterThanOrEqual(hits.size / 2);

  // 画面の中にあり(スマートフォンの縦向きでは端が少し切れてよい)、重ならない
  const slack = vp.width < 600 ? 60 : 0;
  for (const l of ls) {
    expect(l.box.x).toBeGreaterThanOrEqual(-slack);
    expect(l.box.x + l.box.w).toBeLessThanOrEqual(vp.width + slack);
    expect(l.box.y).toBeGreaterThanOrEqual(0);
    expect(l.box.y + l.box.h).toBeLessThanOrEqual(vp.height);
  }
  for (let i = 0; i < ls.length; i++)
    for (let j = i + 1; j < ls.length; j++)
      expect(overlaps(ls[i]!.box, ls[j]!.box), `${ls[i]!.text} と ${ls[j]!.text}`).toBe(false);

  // 時計回りの並びが、ゲノム上の並びと同じ
  expect(cyclicOrderMatches(ls)).toBe(true);

  // F-04: プラスミドの枠の下に「この株にはプラスミドなし」
  // 隣の菌(PCC 6803)のプラスミドの名前も注記なので、MG1655 の分だけを見る
  const note = page.locator(`[data-testid="gene-labels"] li[data-kind="note"][data-replicon^="${MG}:"]`);
  await expect(note).toHaveCount(1);
  await expect(note).toHaveText("この株にはプラスミドなし");
  const [nx, ny] = ((await note.getAttribute("data-pos")) ?? "").split(",").map(Number);
  const frame = (await rings(page, MG)).find((r) => r.id === `${MG}:plasmid`)!;
  expect(ny!).toBeGreaterThan(frame.cy + frame.r);
  expect(Math.abs(nx! - frame.cx)).toBeLessThan(frame.r);
  // 文字が実際に描かれている(文字の行に、背景より暗い画素がある)
  let dark = 0;
  for (let dy = -3; dy <= 3; dy += 1.5)
    for (let dx = -40; dx <= 40; dx += 2) {
      const [r, g, b] = await pixel(page, nx! + dx, ny! + dy);
      if (r! + g! + b! < 600) dark++;
    }
  expect(dark).toBeGreaterThan(0);

  // 縮尺バー: 単位つきで出ている
  const bar = page.getByTestId("scale-bar");
  await expect(bar).toBeVisible();
  // 横と縦の2本が L字形(同じ長さで、縦は横の左端から上へ伸びる)
  const h = (await page.getByTestId("scale-bar-horizontal").boundingBox())!;
  const v = (await page.getByTestId("scale-bar-vertical").boundingBox())!;
  expect(h.width).toBeGreaterThanOrEqual(60);
  // 角(横のバーの左下)から測った長さが、縦と横で同じ
  expect(Math.abs(h.y + h.height - v.y - h.width)).toBeLessThan(1);
  expect(Math.abs(v.x - h.x)).toBeLessThan(1);
  expect(v.y + v.height).toBeLessThanOrEqual(h.y + 1);
  await expect(bar).toHaveText(/^\d+ (bp|kbp|Mbp)\uFF08染色体\uFF09$/);
  expect(errors).toEqual([]);
});

test("拡大すると lac のまとまりが分かれ、縮尺バーの値が小さくなる", async ({ page }) => {
  await open(page, "/?tags=lactose-catabolism");
  await frameChromosome(page, MG, 0.3);
  const before = await page.getByTestId("scale-bar").textContent();
  // lacY・lacZ・lacI の目盛りの近くへ寄る
  const lac = (await labels(page)).find((l) => l.symbols.includes("lacZ"))!;
  expect(lac.symbols.length).toBeGreaterThan(1);
  for (let i = 0; i < 80; i++) {
    const cur = (await labels(page)).find((l) => l.symbols.includes("lacZ"));
    if (cur && cur.symbols.length === 1) break;
    const [chr] = await rings(page, MG);
    // lac の位置(約 366 kbp)の、環の上の点
    const a = (2 * Math.PI * 366_000) / 4_641_652;
    await page.mouse.move(Math.round(chr!.cx + chr!.r * Math.sin(a)), Math.round(chr!.cy - chr!.r * Math.cos(a)));
    await page.mouse.wheel(0, -200);
    await page.waitForTimeout(40);
  }
  const symbols = (await labels(page)).filter((l) => l.symbols.some((s) => s.startsWith("lac")));
  // ヒットなので、ゲノム上の順の番号が付く(lacY・lacZ・lacI の順)
  expect(symbols.map((l) => l.text).sort()).toEqual(["① lacY", "② lacZ", "③ lacI"]);
  const after = await page.getByTestId("scale-bar").textContent();
  expect(after).not.toBe(before);
});

test("テスト専用ページ: 架空のプラスミド2本が重ならず、原点をまたぐ遺伝子にもラベルが付く", async ({ page }, info) => {
  const errors = await open(page, HARNESS);
  // 架空の遺伝子(名前は tst で始まる)を「探す」で出す
  await showBySearch(page, "tst");
  await frameChromosome(page, FICT, 0.22);
  await page.waitForTimeout(100);

  const rs = await rings(page, FICT);
  expect(rs).toHaveLength(3);
  for (let i = 0; i < rs.length; i++)
    for (let j = i + 1; j < rs.length; j++) {
      const a = rs[i]!;
      const b = rs[j]!;
      expect(Math.hypot(a.cx - b.cx, a.cy - b.cy), `${a.id} と ${b.id}`).toBeGreaterThan(a.r + b.r);
    }

  const ls = await labels(page);
  // 名前は地図か、置けなければ読み上げ用の一覧にある(P4 タスクB)
  const symbols = [...ls.flatMap((l) => l.symbols), ...(await hiddenLabelSymbols(page))];
  for (const s of ["tstD", "tstG", "tstJ"]) expect(symbols).toContain(s);
  for (const id of [`${FICT}:chr`, `${FICT}:p1`, `${FICT}:p2`]) {
    const mine = ls.filter((l) => l.replicon === id);
    if (mine.length > 1) expect(cyclicOrderMatches(mine), id).toBe(true);
  }
  // 「プラスミドなし」は出ない(Q-18 から、プラスミドの環の中に名前が出る)
  await expect(
    page.locator('[data-testid="gene-labels"] li[data-kind="note"]').filter({ hasText: "プラスミドなし" }),
  ).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("fictional-plasmids.png") });
  expect(errors).toEqual([]);
});
