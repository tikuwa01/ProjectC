// 目盛りを直接押す(P3 タスク3。SPEC.md 4章): マウスは目盛りのまわり 3px、指は 10px。
// 押したあとはラベルと同じ(株の視点は1回目が下見)。パソコン、スマートフォン縦・横の3通りで流す。

import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { focus, isMobile, type LabelInfo, labels, MG, open, press, settle } from "./helpers.js";

/** 遺伝子名 → 鎖(周辺の遺伝子の軽いファイルから。初期データも含む全遺伝子) */
const STRAND = new Map(
  (JSON.parse(readFileSync("public/neighbors/NC_000913.3.json", "utf8")).genes as string[][]).map(
    ([, sym, , , strand]) => [sym!, strand!] as const,
  ),
);
const panel = (page: Page) => page.getByTestId("gene-panel");
const symbol = (page: Page) => page.locator(".gene-panel-symbol");

/**
 * 株の視点を、タグで遺伝子を出した形で開く(P5-1b: 株の視点は選ぶまで遺伝子が出ない)。
 * DNA複製(ゲノムのあちこち)とラクトース分解(lac ×3)。合わせて50個以下なので、名前は重なっても出る。
 * タグの一覧を開いて選ぶと、一覧を避けた位置に寄り、菌の体を押すと株の視点の位置へ戻る(今どおり)ので、
 * 外へ離れた所を押すテストのために URL で開く
 */
async function toStrain(page: Page) {
  await open(page, `/?strain=${MG}&tags=dna-replication,lactose-catabolism`);
  await expect.poll(() => focus(page)).toBe(`strain:${MG}`);
  await expect.poll(async () => (await labels(page)).length).toBeGreaterThan(10);
  await settle(page);
}

/** 環の左右にある、−鎖(目盛りは環の線から内側)の1つだけの遺伝子のラベル。ラベルから離れた所を押せる */
async function sideLabel(page: Page): Promise<LabelInfo> {
  const vp = page.viewportSize()!;
  const l = (await labels(page)).find((x) => {
    if (x.symbols.length !== 1 || STRAND.get(x.symbols[0]!) !== "-") return false;
    const dx = x.tick.x - x.ringCenter.x;
    const dy = x.tick.y - x.ringCenter.y;
    const side = Math.abs(dx) / Math.hypot(dx, dy) > 0.85;
    return side && x.tick.x > 30 && x.tick.x < vp.width - 30 && x.tick.y > 140 && x.tick.y < vp.height - 30;
  });
  expect(l, "環の左右に −鎖の遺伝子のラベルがある").toBeTruthy();
  return l!;
}

/** 目盛り(環の線の上)から、外へ d px 離れた点 */
function outward(l: LabelInfo, d: number) {
  const dx = l.tick.x - l.ringCenter.x;
  const dy = l.tick.y - l.ringCenter.y;
  const n = Math.hypot(dx, dy);
  return { x: l.tick.x + (dx / n) * d, y: l.tick.y + (dy / n) * d };
}
/** 目盛りの中(環の線から内へ 4px) */
const inside = (l: LabelInfo) => outward(l, -4);

test.describe("目盛りを直接押す", () => {
  test.use({ reducedMotion: "reduce" });

  test("株の視点で目盛りを押すと下見、もう一度押すとその遺伝子へ寄る", async ({ page }) => {
    await toStrain(page);
    const l = await sideLabel(page);
    await press(page, inside(l));
    await expect(panel(page)).toBeVisible();
    await expect(symbol(page)).toHaveText(l.symbols[0]!);
    expect(await focus(page)).toBe(`strain:${MG}`);
    await settle(page);
    // 下見で地図がずれることがあるので、目盛りを探し直す
    const now = (await labels(page)).find((x) => x.symbols[0] === l.symbols[0] && x.symbols.length === 1)!;
    await press(page, inside(now));
    await expect.poll(() => focus(page)).toMatch(/^gene:/);
    await expect(page).toHaveURL(/&gene=/);
  });

  test("目盛りから外へ 6px: マウスでは押せず、指では押せる", async ({ page }) => {
    await toStrain(page);
    const l = await sideLabel(page);
    await press(page, outward(l, 6));
    if (isMobile(page)) {
      await expect(panel(page)).toBeVisible();
      await expect(symbol(page)).toHaveText(l.symbols[0]!);
    } else {
      await page.waitForTimeout(300);
      await expect(panel(page)).toHaveCount(0);
      // 3px 以内なら押せる
      await press(page, outward(l, 2));
      await expect(symbol(page)).toHaveText(l.symbols[0]!);
    }
    expect(await focus(page)).toBe(`strain:${MG}`);
  });

  test("目盛りから外へ 14px は、指でも押せない", async ({ page }) => {
    await toStrain(page);
    const l = await sideLabel(page);
    await press(page, outward(l, 14));
    await page.waitForTimeout(300);
    await expect(panel(page)).toHaveCount(0);
  });

  test("「lac ×3」のまとまりでも、目盛りを押すとその1つを下見できる(寄らない)", async ({ page }) => {
    await toStrain(page);
    const group = (await labels(page)).find((x) => x.symbols.includes("lacZ") && x.symbols.length > 1);
    expect(group).toBeTruthy();
    const before = await page.getByTestId("map").getAttribute("data-camera");
    await press(page, inside(group!));
    await expect(panel(page)).toBeVisible();
    expect(group!.symbols).toContain(await symbol(page).textContent());
    expect(await focus(page)).toBe(`strain:${MG}`);
    await settle(page);
    // まとまりのラベルを押したとき(分かれるまで寄る)とは違い、倍率は変わらない
    const k = (s: string | null) => Number((s ?? "").split(",")[2]);
    expect(k(await page.getByTestId("map").getAttribute("data-camera"))).toBeCloseTo(k(before), 6);
  });
});
