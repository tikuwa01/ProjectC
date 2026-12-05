// 遺伝子強調モード(F-10。PLAN.md P3 タスク4、SPEC.md 4章・5章)。
// 受け入れ基準: 切り替えると長い区間が縮まり、遺伝子が通常より大きく見える。同じ環の中では、縮める前に長い区間ほど、
// 縮めたあとも長い。遺伝子の並び順は変わらない。いまのモードが画面で分かり、通常に戻すと正確な位置に戻る。
// あわせて、強調中でも F-01〜F-08 の主な流れが2株で成り立つことを確かめる。
// パソコン、スマートフォン縦、スマートフォン横の3通りで流す(playwright.config.ts)。

import { expect, type Page, test } from "@playwright/test";
import { bodyCenter, focus, labels, MG, open, press, pressGene, settle, waitLabel } from "./helpers.js";

const SYN = "synechocystis-pcc6803";
const MG_CHR = `${MG}:chr`;

const emphasisButton = (page: Page) => page.getByTestId("mode-emphasis");
const normalButton = (page: Page) => page.getByTestId("mode-normal");
const map = (page: Page) => page.getByTestId("map");

async function toStrain(page: Page, strain: string) {
  await press(page, await bodyCenter(page, strain));
  await expect.poll(() => focus(page)).toBe(`strain:${strain}`);
  await settle(page);
}

/** 詳細のある遺伝子の、いまの弧(ラジアン)。遺伝子名 → 弧 */
async function geneArcs(page: Page, strain = MG): Promise<Map<string, number>> {
  const raw = (await map(page).getAttribute("data-gene-arcs")) ?? "";
  const prefix = strain === MG ? "init:" : `init:${SYN}:`;
  const out = new Map<string, number>();
  for (const item of raw.split(";").filter(Boolean)) {
    const i = item.lastIndexOf(":");
    const id = item.slice(0, i);
    if (!id.startsWith(prefix) || (strain === MG && id.startsWith(`init:${SYN}`))) continue;
    out.set(id.slice(prefix.length), Number(item.slice(i + 1)));
  }
  return out;
}

/** 縮めた区間(点線): 環・元の長さ(bp)・弧 */
async function gaps(page: Page) {
  const raw = (await map(page).getAttribute("data-gaps")) ?? "";
  return raw
    .split(";")
    .filter(Boolean)
    .map((s) => {
      const [ring, bp, arc] = s.split(",");
      return { ring: ring!, bp: Number(bp), arc: Number(arc) };
    });
}

/** その環のラベルを、角度(真上から時計回り)の順に並べたときの、遺伝子の始まりの位置 */
async function startsByAngle(page: Page, replicon: string) {
  const ls = (await labels(page)).filter((l) => l.replicon === replicon && l.origin === "detailed");
  const angle = (l: (typeof ls)[number]) => {
    const a = Math.atan2(l.tick.x - l.ringCenter.x, -(l.tick.y - l.ringCenter.y));
    return a < 0 ? a + 2 * Math.PI : a;
  };
  return ls.sort((a, b) => angle(a) - angle(b)).map((l) => Math.min(...l.starts));
}

async function turnOn(page: Page) {
  await emphasisButton(page).click();
  await expect(emphasisButton(page)).toHaveAttribute("aria-pressed", "true");
  await expect(map(page)).toHaveAttribute("data-emphasis", "on");
  await settle(page);
}

test.describe("F-10: 遺伝子強調モード(動きを減らす設定)", () => {
  test.use({ reducedMotion: "reduce" });

  test("MG1655: 切り替えると遺伝子が大きく、点線の区間ができ、注記が出る。並び順は同じ。通常に戻すと元の位置", async ({
    page,
  }) => {
    const { errors } = await open(page);
    // 0段目は一覧でも出る。最初は通常
    await expect(normalButton(page)).toHaveAttribute("aria-pressed", "true");
    await toStrain(page, MG);
    const before = await geneArcs(page);
    expect(before.size).toBe(20);
    expect(await gaps(page)).toEqual([]);
    await expect(page.getByTestId("emphasis-note")).toBeHidden();

    await turnOn(page);
    const after = await geneArcs(page);
    for (const [sym, a] of before) expect(after.get(sym)!, sym).toBeGreaterThan(a * 20);
    const g = await gaps(page);
    expect(g.length).toBeGreaterThan(10);
    await expect(page.getByTestId("emphasis-note")).toHaveText("遺伝子のない区間を縮めて表示中");
    await expect(page.getByTestId("scale-bar")).toContainText("遺伝子の中");
    // 並び順: 角度の順に並べると、始まりの位置も小さい順
    const starts = await startsByAngle(page, MG_CHR);
    expect(starts.length).toBeGreaterThan(10);
    expect([...starts].sort((a, b) => a - b)).toEqual(starts);

    await normalButton(page).click();
    await expect(map(page)).toHaveAttribute("data-emphasis", "off");
    await settle(page);
    const back = await geneArcs(page);
    for (const [sym, a] of before) expect(back.get(sym)!, sym).toBeCloseTo(a, 9);
    expect(await gaps(page)).toEqual([]);
    await expect(page.getByTestId("emphasis-note")).toBeHidden();
    await expect(page.getByTestId("scale-bar")).not.toContainText("遺伝子の中");
    expect(errors).toEqual([]);
  });

  test("縮める前に長い区間ほど、縮めたあとも長い(2株・環ごと)", async ({ page }) => {
    await open(page);
    await toStrain(page, MG);
    await turnOn(page);
    const all = await gaps(page);
    const rings = new Set(all.map((x) => x.ring));
    expect(rings.has(MG_CHR)).toBe(true);
    expect([...rings].some((r) => r.startsWith(`${SYN}:`))).toBe(true);
    for (const ring of rings) {
      const list = all.filter((x) => x.ring === ring).sort((a, b) => a.bp - b.bp);
      for (let i = 1; i < list.length; i++)
        if (list[i]!.bp > list[i - 1]!.bp) expect(list[i]!.arc, ring).toBeGreaterThan(list[i - 1]!.arc);
    }
  });

  test("タグ「DNA複製」・探す文字 dna と組み合わせると、ヒットが大きく見えるよう縮め方が変わる", async ({ page }) => {
    await open(page);
    await toStrain(page, MG);
    await turnOn(page);
    const plain = await geneArcs(page);
    // タグ: ヒット(dnaA・dnaE・gyrA)だけが対象になり、さらに大きくなる。ほかは対象から外れて小さくなる
    await page.getByTestId("tag-button").click();
    await page.locator('.tag-chip[data-tag="DNA複製"]').click();
    await page.getByTestId("tag-close").click();
    await settle(page);
    const tagged = await geneArcs(page);
    for (const s of ["dnaA", "dnaE", "gyrA"]) expect(tagged.get(s)!, s).toBeGreaterThan(plain.get(s)! * 1.5);
    expect(tagged.get("lacZ")!).toBeLessThan(plain.get("lacZ")! / 5);
    // 番号つきのラベルは、そのまま
    await expect
      .poll(async () => (await labels(page)).map((l) => l.text).filter((t) => /^[①-⑳]/u.test(t)).length)
      .toBe(3);
    // タグを外して、探す文字 dna
    await page.getByTestId("tag-button").click();
    await page.locator('.tag-chip[data-tag="DNA複製"]').click();
    await page.getByTestId("tag-close").click();
    await page.getByTestId("search-button").click();
    await page.getByTestId("search-input").fill("dna");
    await page.keyboard.press("Escape");
    await settle(page);
    const searched = await geneArcs(page);
    expect(searched.get("dnaA")!).toBeGreaterThan(plain.get("dnaA")!);
    expect(searched.get("lacZ")!).toBeLessThan(plain.get("lacZ")! / 5);
  });

  test("強調中でも: 2回押して寄る・詳細パネル・周辺の遺伝子・「戻る」・次の菌。遺伝子の視点で切り替えても、遺伝子は同じ場所", async ({
    page,
  }) => {
    const { errors } = await open(page);
    await toStrain(page, MG);
    await turnOn(page);
    await pressGene(page, await waitLabel(page, "gyrA"));
    await expect(page).toHaveURL(/&gene=b2231/);
    await expect(page.getByTestId("gene-panel")).toBeVisible();
    await settle(page);
    // 遺伝子の中まで寄ると、ふだんの L2 と同じく灰色の周辺の遺伝子も出る
    await expect
      .poll(async () => (await labels(page)).filter((l) => l.origin === "neighbor").length)
      .toBeGreaterThan(0);
    await expect(page.getByTestId("scale-bar")).toContainText("遺伝子の中");

    // 遺伝子の視点で通常へ: gyrA の目盛りは画面の同じ場所に残る
    const at = (await labels(page)).find((l) => l.symbols.includes("gyrA"))!.tick;
    await normalButton(page).click();
    await settle(page);
    const now = (await labels(page)).find((l) => l.symbols.includes("gyrA"))!.tick;
    expect(Math.hypot(now.x - at.x, now.y - at.y)).toBeLessThan(6);
    await emphasisButton(page).click();
    await settle(page);

    // 「戻る」で株へ。モードはそのまま
    await page.getByTestId("back").click();
    await expect.poll(() => focus(page)).toBe(`strain:${MG}`);
    await expect(emphasisButton(page)).toHaveAttribute("aria-pressed", "true");
    // 次の菌へ: 強調のまま。プラスミドの環も縮む
    await page.getByTestId("strain-next").click();
    await expect.poll(() => focus(page)).toBe(`strain:${SYN}`);
    await settle(page);
    await expect(emphasisButton(page)).toHaveAttribute("aria-pressed", "true");
    const rings = new Set((await gaps(page)).map((x) => x.ring));
    for (const p of ["pSYSM", "pSYSX", "pSYSA", "pSYSG"]) expect(rings.has(`${SYN}:${p}`), p).toBe(true);
    expect(errors).toEqual([]);
  });

  test("周辺の遺伝子(thrA)を探して選ぶと、そのまわり(遺伝子の視点の窓)も対象に入り、灰色の周辺の遺伝子が出る", async ({
    page,
  }) => {
    await open(page);
    await toStrain(page, MG);
    await turnOn(page);
    const chr = async () => (await gaps(page)).filter((x) => x.ring === MG_CHR).length;
    const before = await chr();
    await page.getByTestId("search-button").click();
    await page.getByTestId("search-input").fill("thrA");
    const option = page.locator('[data-testid="search-results"] [role="option"]', { hasText: "thrA" }).first();
    await expect(option).toBeVisible();
    await option.click();
    await expect.poll(() => focus(page)).toMatch(/^gene:/);
    // 探す文字の絞り込みを外すと、対象は初期データと、注目中の thrA のまわり。縮めた区間が1つ分かれる
    await page.getByTestId("search-clear").click();
    await settle(page);
    await expect.poll(chr).toBe(before + 1);
    await expect
      .poll(async () => (await labels(page)).filter((l) => l.origin === "neighbor").length)
      .toBeGreaterThan(0);
  });

  test("PCC 6803「DNA修復」: プラスミドのヒットは「pSYSA ① recD2」。再読み込みすると通常に戻る", async ({ page }) => {
    await open(page);
    await toStrain(page, SYN);
    await turnOn(page);
    await page.getByTestId("tag-button").click();
    await page.locator('.tag-chip[data-tag="DNA修復"]').click();
    await page.getByTestId("tag-close").click();
    await settle(page);
    await expect
      .poll(async () => (await labels(page)).filter((l) => l.replicon === `${SYN}:pSYSA`).map((l) => l.text))
      .toEqual(["pSYSA ① recD2"]);
    await page.reload();
    await settle(page);
    await expect(normalButton(page)).toHaveAttribute("aria-pressed", "true");
    await expect(map(page)).toHaveAttribute("data-emphasis", "off");
    expect(page.url()).not.toContain("emphasis");
  });
});

test.describe("F-10: 切り替えのアニメーション", () => {
  test("約0.6秒で縮み、途中の間は遺伝子が通常と強調の間の大きさ", async ({ page }) => {
    await open(page, `/?strain=${MG}`);
    await settle(page);
    const before = (await geneArcs(page)).get("lacZ")!;
    await emphasisButton(page).click();
    await expect(map(page)).toHaveAttribute("data-emphasis-animating", "true");
    await page.waitForTimeout(250);
    const mid = (await geneArcs(page)).get("lacZ")!;
    await expect(map(page)).not.toHaveAttribute("data-emphasis-animating", "true", { timeout: 3000 });
    const end = (await geneArcs(page)).get("lacZ")!;
    expect(mid).toBeGreaterThan(before);
    expect(mid).toBeLessThan(end);
  });
});
