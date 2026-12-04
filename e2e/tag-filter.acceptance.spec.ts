// 役割タグの絞り込み(F-05。PLAN.md P3 タスク1、SPEC.md 4章・5章、DESIGN.md 4.6.3〜4.6.5)。
// 受け入れ基準: 該当する遺伝子だけが残り、ゲノム上の並び順と、隣り合う遺伝子どうしの距離が分かる。
// あわせて、絞り込み中でも F-01〜F-04 と菌から菌へ(Q-14)が成り立つことを、2株で確かめる。
// パソコン、スマートフォン縦、スマートフォン横の3通りで流す(playwright.config.ts)。

import { expect, type Page, test } from "@playwright/test";
import { bodyCenter, camera, focus, labels, MG, open, press, settle, waitLabel } from "./helpers.js";

const SYN = "synechocystis-pcc6803";
const MG_CHR = `${MG}:chr`;

const tagButton = (page: Page) => page.getByTestId("tag-button");
const panel = (page: Page) => page.getByTestId("tag-panel");
const chip = (page: Page, tag: string) => page.locator(`.tag-chip[data-tag="${tag}"]`);
const notes = (page: Page, kind: string, replicon: string) =>
  page.locator(`[data-testid="gene-labels"] li[data-kind="${kind}"][data-replicon="${replicon}"]`);

/** 一覧を開いて、株へ寄る */
async function toStrain(page: Page, strain: string) {
  await press(page, await bodyCenter(page, strain));
  await expect.poll(() => focus(page)).toBe(`strain:${strain}`);
  await settle(page);
}

/** タグを選んで、一覧を閉じる */
async function choose(page: Page, ...tags: string[]) {
  if (!(await panel(page).isVisible())) await tagButton(page).click();
  for (const t of tags) await chip(page, t).click();
  await page.getByTestId("tag-close").click();
  await expect(panel(page)).toHaveCount(0);
  await settle(page);
}

/** その環のラベルの文字 */
async function labelTexts(page: Page, replicon: string) {
  return (await labels(page)).filter((l) => l.replicon === replicon).map((l) => l.text);
}

test.describe("F-05: 役割タグで絞り込む(動きを減らす設定)", () => {
  test.use({ reducedMotion: "reduce" });

  test("一覧ではタグを出さない。株の視点ではタグが件数つきで、件数の多い順に並ぶ", async ({ page }) => {
    const { errors } = await open(page);
    await expect(tagButton(page)).toHaveCount(0);
    await toStrain(page, MG);
    await expect(tagButton(page)).toHaveText("タグ");
    await tagButton(page).click();
    await expect(panel(page)).toBeVisible();
    const counts = await page.locator(".tag-chip .tag-chip-count").allTextContents();
    expect(counts.length).toBeGreaterThan(10);
    const nums = counts.map(Number);
    expect([...nums].sort((a, b) => b - a)).toEqual(nums);
    await expect(chip(page, "ラクトース分解")).toContainText("3");
    // 原点の印は、絞り込みに関係なくいつも出る
    await expect(notes(page, "origin", MG_CHR)).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test("MG1655「ラクトース分解」: ヒット3個だけが並び順の番号つきで残り、そこへ寄る。注目点と URL は変わらない", async ({
    page,
  }) => {
    const { errors } = await open(page);
    await toStrain(page, MG);
    const before = await camera(page);
    await choose(page, "ラクトース分解");
    await expect(tagButton(page)).toHaveText("タグ 1・ヒット 3");
    expect(await labelTexts(page, MG_CHR)).toEqual(["① lacY", "② lacZ", "③ lacI"]);
    // 周辺の遺伝子(灰色)は出さない
    expect((await labels(page)).filter((l) => l.origin === "neighbor")).toEqual([]);
    expect((await camera(page)).k).toBeGreaterThan(before.k * 50);
    expect(await focus(page)).toBe(`strain:${MG}`);
    await expect(page).toHaveURL(new RegExp(`\\?strain=${MG}$`));

    // 解除すると元に戻る(株の視点へ)
    await tagButton(page).click();
    await page.getByTestId("tag-clear").click();
    await page.getByTestId("tag-close").click();
    await settle(page);
    expect(Math.abs((await camera(page)).k / before.k - 1)).toBeLessThan(0.01);
    expect(await labelTexts(page, MG_CHR)).not.toContain("① lacY");
    await expect(tagButton(page)).toHaveText("タグ");
    expect(errors).toEqual([]);
  });

  test("距離: 「DNA複製」の3個の間に、原点をまたぐ区間も含めて3つの距離が出る。2つ選ぶと「または」", async ({
    page,
  }) => {
    await open(page);
    await toStrain(page, MG);
    await choose(page, "DNA複製");
    expect(await labelTexts(page, MG_CHR)).toEqual(["① dnaE", "② gyrA", "③ dnaA"]);
    const d = notes(page, "distance", MG_CHR);
    await expect(d).toHaveCount(3);
    for (const t of await d.allTextContents()) expect(t).toMatch(/^(≈ )?[\d.]+ (bp|kbp|Mbp)$/);

    await choose(page, "ラクトース分解");
    await expect(tagButton(page)).toHaveText("タグ 2・ヒット 6");
    await tagButton(page).click();
    await expect(page.getByTestId("tag-hit-count")).toHaveText("ヒット 6 個");
  });

  test("PCC 6803: 「光合成」は染色体の5個(広いので株の視点)、「DNA修復」は染色体とプラスミドにまたがるので株の視点", async ({
    page,
  }) => {
    const { errors } = await open(page);
    await toStrain(page, SYN);
    const strainView = await camera(page);
    await choose(page, "光合成");
    await expect(tagButton(page)).toHaveText("タグ 1・ヒット 5");
    const texts = await labelTexts(page, `${SYN}:chr`);
    expect(texts.join(" ")).toMatch(/①.*②.*③.*④.*⑤/);
    expect(Math.abs((await camera(page)).k / strainView.k - 1)).toBeLessThan(0.01);

    await tagButton(page).click();
    await chip(page, "光合成").click();
    await choose(page, "DNA修復");
    expect(await labelTexts(page, `${SYN}:chr`)).toEqual(["① recA"]);
    expect(await labelTexts(page, `${SYN}:pSYSA`)).toEqual(["① recD2"]);
    expect(Math.abs((await camera(page)).k / strainView.k - 1)).toBeLessThan(0.01);
    expect(errors).toEqual([]);
  });

  test("絞り込み中でも F-03(遺伝子を押すと詳細)・F-04(プラスミドなし)が成り立つ。注目している遺伝子はヒットでなくても残る", async ({
    page,
  }) => {
    await open(page);
    await toStrain(page, MG);
    await choose(page, "DNA複製");
    await expect(notes(page, "note", `${MG}:plasmid`)).toHaveText(["この株にはプラスミドなし"]);
    await press(page, await waitLabel(page, (s) => s.length === 1 && s[0] === "gyrA"));
    await expect(page).toHaveURL(/gene=b2231$/);
    await settle(page);
    await expect(page.getByTestId("gene-panel")).toContainText("gyrA");

    // 遺伝子の視点でタグを変えても、カメラは動かず、見ている遺伝子は残る(番号なし)
    const k = (await camera(page)).k;
    await tagButton(page).click();
    await chip(page, "DNA複製").click();
    await chip(page, "ラクトース分解").click();
    await page.getByTestId("tag-close").click();
    await settle(page);
    expect((await camera(page)).k).toBe(k);
    expect(await labelTexts(page, MG_CHR)).toContain("gyrA");
    await expect(page.getByTestId("gene-panel")).toContainText("gyrA");
  });

  test("Esc は、まずタグの一覧を閉じる。もう一度で「戻る」", async ({ page }) => {
    await open(page);
    await toStrain(page, MG);
    await tagButton(page).click();
    await page.keyboard.press("Escape");
    await expect(panel(page)).toHaveCount(0);
    expect(await focus(page)).toBe(`strain:${MG}`);
    await page.keyboard.press("Escape");
    await expect.poll(() => focus(page)).toBe("list");
  });

  test("絞り込みは、菌から菌へ移っても「戻る」でも残る。ヒットのない株では「該当なし」", async ({ page }) => {
    await open(page);
    await toStrain(page, MG);
    await choose(page, "ラクトース分解");
    await page.getByTestId("strain-next").click();
    await expect.poll(() => focus(page)).toBe(`strain:${SYN}`);
    await expect(page.getByRole("status")).toContainText("該当なし");
    await expect(tagButton(page)).toHaveText("タグ 1・ヒット 0");
    // 選んだタグは、移った先の一覧にも件数 0 で残り、外せる
    await tagButton(page).click();
    await expect(chip(page, "ラクトース分解")).toContainText("0");
    await expect(chip(page, "ラクトース分解")).toHaveAttribute("aria-pressed", "true");
    await page.getByTestId("tag-close").click();

    await page.getByTestId("strain-prev").click();
    await expect.poll(() => focus(page)).toBe(`strain:${MG}`);
    await settle(page);
    // 移った先は株の視点(SPEC.md 4章の Q-14 のまま)。3個は近いので「①〜③ lac ×3」にまとまる
    expect(await labelTexts(page, MG_CHR)).toEqual(["①〜③ lac ×3"]);
    await page.getByTestId("back").click();
    await expect.poll(() => focus(page)).toBe("list");
    await settle(page);
    await toStrain(page, MG);
    await expect(tagButton(page)).toHaveText("タグ 1・ヒット 3");
  });
});
