// タグの組み合わせ OR/AND(SPEC.md 4章 F-05、Q-34・Q-35)。
// 件数の期待値は、タグの索引(public/tags。件数の正本)からテストの側で別に数えた共通部分・和と照らす。
// パソコン、スマートフォン縦、スマートフォン横の3通りで流す(playwright.config.ts)。320×568 は最後の describe。

import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { markIds, MG, open, settle } from "./helpers.js";

const SYN = "synechocystis-pcc6803";
const NO_HITS_AND =
  "該当なし: 選んだタグを全部持つ遺伝子は、この株にありません。タグを外すか「どれか」に切り替えてください";

/** タグの索引(public/tags。件数の正本) */
const INDEX = (strain: string) =>
  (JSON.parse(readFileSync(`public/tags/${strain}.json`, "utf8")) as { tags: Record<string, string[]> }).tags;
/** 索引から数えた、2つのタグの共通部分(AND)と和(OR)の遺伝子の番号 */
function expected(strain: string, a: string, b: string) {
  const t = INDEX(strain);
  const A = new Set(t[a]);
  const B = new Set(t[b]);
  return { and: new Set([...A].filter((l) => B.has(l))), or: new Set([...A, ...B]) };
}

const tagButton = (page: Page) => page.getByTestId("tag-button");
const panel = (page: Page) => page.getByTestId("tag-panel");
const modeGroup = (page: Page) => page.getByRole("group", { name: "複数のタグの組み合わせ" });
const modeOption = (page: Page, m: "or" | "and") => page.locator(`.tag-mode-option[data-mode="${m}"]`);
const query = (page: Page) => new URL(page.url()).searchParams;

async function openPanel(page: Page) {
  if (!(await panel(page).isVisible())) await tagButton(page).click();
  await expect(page.getByTestId("tag-loading")).toHaveCount(0);
}

/**
 * MG1655 の目盛りの id(隣の株の分は除く。周辺の遺伝子は ncbi:b…、初期データは init:<名前>。tag-filter と同じ見分け方)
 */
async function mgMarks(page: Page) {
  return (await markIds(page)).filter((id) => /^(ncbi:b|init:[^:]+$)/.test(id));
}

test.describe("タグの組み合わせ OR/AND(F-05)", () => {
  test("MG1655 の dna-replication と dna-repair: OR と AND で件数が違い、索引で数えた和・共通部分と同じ", async ({
    page,
  }) => {
    const { and, or } = expected(MG, "dna-replication", "dna-repair");
    expect(and.size).toBeGreaterThan(0);
    expect(and.size).toBeLessThan(or.size);
    const { errors } = await open(page, `/?strain=${MG}&tags=dna-replication,dna-repair`);
    await settle(page);
    // 既定は OR(URL に tagmode なし)
    await expect(tagButton(page)).toHaveText(`タグ 2・ヒット ${or.size}`);
    expect(query(page).get("tagmode")).toBeNull();
    await expect.poll(async () => (await mgMarks(page)).length).toBe(or.size);

    await openPanel(page);
    await expect(modeGroup(page)).toBeVisible();
    await expect(modeOption(page, "or")).toHaveAttribute("aria-pressed", "true");
    await expect(modeOption(page, "and")).toHaveAttribute("aria-pressed", "false");
    await modeOption(page, "and").click();
    await expect(modeOption(page, "and")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("tag-hit-count")).toHaveText(`ヒット ${and.size} 個(全部を持つ)`);
    await expect(tagButton(page)).toHaveText(`タグ 2(全部)・ヒット ${and.size}`);
    expect(query(page).get("tagmode")).toBe("and");
    expect(query(page).get("tags")).toBe("dna-replication,dna-repair");
    await expect.poll(async () => (await mgMarks(page)).length).toBe(and.size);
    // 周辺の遺伝子(番号で引ける分)は、どれも索引の共通部分に入る
    for (const id of await mgMarks(page)) if (id.startsWith("ncbi:")) expect(and.has(id.slice(5)), id).toBe(true);

    // OR に戻すと、URL から tagmode が消えて件数も戻る
    await modeOption(page, "or").click();
    await expect(tagButton(page)).toHaveText(`タグ 2・ヒット ${or.size}`);
    expect(query(page).get("tagmode")).toBeNull();
    expect(errors).toEqual([]);
  });

  test("共有 URL(tagmode=and)で AND のまま開き直せる。再読み込み・次の菌でも残る", async ({ page }) => {
    const { and } = expected(MG, "dna-replication", "dna-repair");
    const { errors } = await open(page, `/?strain=${MG}&tags=dna-replication,dna-repair&tagmode=and`);
    await settle(page);
    await expect(tagButton(page)).toHaveText(`タグ 2(全部)・ヒット ${and.size}`);
    await page.reload();
    await expect(page.getByTestId("map")).toHaveAttribute("data-camera", /,/);
    await settle(page);
    await expect(tagButton(page)).toHaveText(`タグ 2(全部)・ヒット ${and.size}`);
    expect(query(page).get("tagmode")).toBe("and");
    // 菌から菌へ(Q-14): URL は移った先の株に書き換わり、タグと組み合わせは残る
    await page.getByTestId("strain-next").click();
    await expect.poll(() => query(page).get("strain")).toBe(SYN);
    expect(query(page).get("tagmode")).toBe("and");
    const syn = expected(SYN, "dna-replication", "dna-repair").and;
    await expect(tagButton(page)).toHaveText(`タグ 2(全部)・ヒット ${syn.size}`);
    expect(errors).toEqual([]);
  });

  test("タグが1つ以下では切り替えを出さず、URL に tagmode を付けない。AND は覚えておき、2つ目で効く(Q-35)", async ({
    page,
  }) => {
    const { and } = expected(MG, "dna-replication", "dna-repair");
    await open(page, `/?strain=${MG}&tags=dna-replication&tagmode=and`);
    await settle(page);
    // タグが1つなら tagmode は書かない
    expect(query(page).get("tagmode")).toBeNull();
    await openPanel(page);
    await expect(modeGroup(page)).toHaveCount(0);
    await expect(tagButton(page)).toHaveText(`タグ 1・ヒット ${INDEX(MG)["dna-replication"]!.length}`);
    // 2つ目を選ぶと、覚えていた AND で効く
    await page.locator('.tag-chip[data-tag-id="dna-repair"]').click();
    await expect(modeOption(page, "and")).toHaveAttribute("aria-pressed", "true");
    await expect(tagButton(page)).toHaveText(`タグ 2(全部)・ヒット ${and.size}`);
    expect(query(page).get("tagmode")).toBe("and");
    // 1つに戻すと切り替えは隠れ、URL から tagmode が消える。「解除」でも AND は覚えたまま
    await page.locator('.tag-chip[data-tag-id="dna-replication"]').click();
    await expect(modeGroup(page)).toHaveCount(0);
    expect(query(page).get("tagmode")).toBeNull();
    await page.getByTestId("tag-clear").click();
    await page.locator('.tag-chip[data-tag-id="dna-replication"]').click();
    await page.locator('.tag-chip[data-tag-id="dna-repair"]').click();
    await expect(modeOption(page, "and")).toHaveAttribute("aria-pressed", "true");
    expect(query(page).get("tagmode")).toBe("and");
  });

  test("AND で0件(dna-replication と transport): 地図の上の知らせ(読み上げ)と一覧の中の案内。OR に戻すと消える", async ({
    page,
  }) => {
    const { and, or } = expected(MG, "dna-replication", "transport");
    // 索引で本当に共通部分が0件であることを、テストの側で数えて確かめる
    expect(and.size).toBe(0);
    const { errors } = await open(page, `/?strain=${MG}&tags=dna-replication,transport&tagmode=and`);
    // 地図の上の知らせ(読み上げはここだけ: role="status" の場所の中)
    await expect(page.getByTestId("map-message")).toHaveText(NO_HITS_AND);
    await expect(page.locator('[role="status"] [data-testid="map-message"]')).toHaveCount(1);
    await settle(page);
    await expect(tagButton(page)).toHaveText("タグ 2(全部)・ヒット 0");
    expect(await mgMarks(page)).toEqual([]);
    await openPanel(page);
    const note = page.getByTestId("tag-and-empty");
    await expect(note).toHaveText(
      "選んだタグを全部持つ遺伝子は、この株にありません。タグを外すか「どれか」に切り替えてください",
    );
    // 一覧の中の案内は、ふつうの文(読み上げの印を付けない)
    await expect(note).not.toHaveAttribute("role", /.*/);
    await expect(note).not.toHaveAttribute("aria-live", /.*/);
    await modeOption(page, "or").click();
    await expect(note).toHaveCount(0);
    await expect(tagButton(page)).toHaveText(`タグ 2・ヒット ${or.size}`);
    expect(errors).toEqual([]);
  });

  test("探す文字とは、AND でも「かつ」", async ({ page }) => {
    const { and } = expected(MG, "dna-replication", "dna-repair");
    await open(page, `/?strain=${MG}&tags=dna-replication,dna-repair&tagmode=and`);
    await settle(page);
    await page.getByTestId("search-button").click();
    await page.getByTestId("search-input").fill("rec");
    await expect(page.getByTestId("search-status")).not.toContainText("読み込み中", { timeout: 15000 });
    await page.keyboard.press("Escape");
    await settle(page);
    // 目盛りは、AND のヒットのうち探す文字にも当てはまるものだけ(AND の外は出ない)
    const marks = await mgMarks(page);
    expect(marks.length).toBeGreaterThan(0);
    expect(marks.length).toBeLessThan(and.size);
    for (const id of marks) if (id.startsWith("ncbi:")) expect(and.has(id.slice(5)), id).toBe(true);
  });
});

test.describe("320×568 でも切り替えを押せる", () => {
  test.use({ viewport: { width: 320, height: 568 } });

  test("切り替えが画面の中にあり、押せて、0件の案内が読める", async ({ page }) => {
    await open(page, `/?strain=${MG}&tags=dna-replication,transport`);
    await settle(page);
    await openPanel(page);
    for (const m of ["or", "and"] as const) {
      const b = (await modeOption(page, m).boundingBox())!;
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(320);
      expect(b.y + b.height).toBeLessThanOrEqual(568);
    }
    await modeOption(page, "and").click();
    await expect(modeOption(page, "and")).toHaveAttribute("aria-pressed", "true");
    const note = (await page.getByTestId("tag-and-empty").boundingBox())!;
    expect(note.x + note.width).toBeLessThanOrEqual(320);
    await expect(tagButton(page)).toHaveText("タグ 2(全部)・ヒット 0");
    const tb = (await tagButton(page).boundingBox())!;
    expect(tb.x + tb.width).toBeLessThanOrEqual(320);
  });
});
