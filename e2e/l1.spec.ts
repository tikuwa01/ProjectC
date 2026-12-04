// 株のレベル(L1)の画面のテスト(PLAN.md P2 T4)。パソコンとスマートフォンの両方で流す。
// 遺伝子の目盛りとラベル、「この株にはプラスミドなし」(F-04)、縮尺バー、架空のプラスミド2本(テスト専用ページ)。

import { expect, type Page, test } from "@playwright/test";

const MG = "ecoli-k12-mg1655";
const FICT = "test-fictional-plasmid-strain";
const HARNESS = "http://localhost:4175/plasmids.html";

interface Ring {
  id: string;
  cx: number;
  cy: number;
  r: number;
}

interface Label {
  text: string;
  replicon: string;
  symbols: string[];
  starts: number[];
  box: { x: number; y: number; w: number; h: number };
  ringCenter: { x: number; y: number };
}

async function open(page: Page, url = "/"): Promise<string[]> {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url);
  await expect(page.getByTestId("map")).toHaveAttribute("data-camera", /,/);
  return errors;
}

async function rings(page: Page, strain: string): Promise<Ring[]> {
  const s = await page.locator(`li[data-strain="${strain}"]`).evaluate((li: HTMLElement) => li.dataset.rings ?? "");
  return s.split(";").map((part) => {
    const [id, cx, cy, r] = part.split(",");
    return { id: id!, cx: Number(cx), cy: Number(cy), r: Number(r) };
  });
}

async function labels(page: Page): Promise<Label[]> {
  return page.locator('[data-testid="gene-labels"] li[data-kind="label"]').evaluateAll((lis: HTMLElement[]) =>
    lis.map((li) => {
      const d = li.dataset;
      const [x, y, w, h] = (d.box ?? "").split(",").map(Number);
      const [cx, cy] = (d.ringCenter ?? "").split(",").map(Number);
      return {
        text: d.text ?? "",
        replicon: d.replicon ?? "",
        symbols: (d.symbols ?? "").split(","),
        starts: (d.starts ?? "").split(",").map(Number),
        box: { x: x!, y: y!, w: w!, h: h! },
        ringCenter: { x: cx!, y: cy! },
      };
    }),
  );
}

async function pixel(page: Page, x: number, y: number): Promise<number[]> {
  return page.getByTestId("map").evaluate(
    (c: HTMLCanvasElement, [px, py]) => {
      const dpr = window.devicePixelRatio || 1;
      const d = c.getContext("2d")!.getImageData(Math.round(px! * dpr), Math.round(py! * dpr), 1, 1).data;
      return [d[0]!, d[1]!, d[2]!];
    },
    [x, y],
  );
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
  for (let i = 0; i < 80; i++) {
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

test("MG1655 の L1: 初期20遺伝子のラベル、プラスミドなし(F-04)、縮尺バー", async ({ page }) => {
  const errors = await open(page);
  await frameChromosome(page, MG, 0.3);
  await page.waitForTimeout(100);
  const vp = page.viewportSize()!;

  const ls = (await labels(page)).filter((l) => l.replicon === `${MG}:chr`);
  // まとめた分も数えて、初期20遺伝子がすべて地図に出る
  expect(ls.reduce((n, l) => n + l.symbols.length, 0)).toBe(20);
  expect(new Set(ls.flatMap((l) => l.symbols)).size).toBe(20);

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
  const note = page.locator('[data-testid="gene-labels"] li[data-kind="note"]');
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
  await open(page);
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
  expect(symbols.map((l) => l.text).sort()).toEqual(["lacI", "lacY", "lacZ"]);
  const after = await page.getByTestId("scale-bar").textContent();
  expect(after).not.toBe(before);
});

test("テスト専用ページ: 架空のプラスミド2本が重ならず、原点をまたぐ遺伝子にもラベルが付く", async ({ page }, info) => {
  const errors = await open(page, HARNESS);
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
  const symbols = ls.flatMap((l) => l.symbols);
  for (const s of ["tstD", "tstG", "tstJ"]) expect(symbols).toContain(s);
  expect(new Set(ls.map((l) => l.replicon))).toEqual(new Set([`${FICT}:chr`, `${FICT}:p1`, `${FICT}:p2`]));
  for (const id of [`${FICT}:chr`, `${FICT}:p1`, `${FICT}:p2`]) {
    const mine = ls.filter((l) => l.replicon === id);
    if (mine.length > 1) expect(cyclicOrderMatches(mine), id).toBe(true);
  }
  await expect(page.locator('[data-testid="gene-labels"] li[data-kind="note"]')).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("fictional-plasmids.png") });
  expect(errors).toEqual([]);
});
