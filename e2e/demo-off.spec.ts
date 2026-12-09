// 架空の体の形の7株をブランチのプレビューで開く ?demo=shapes(体の形の型 段階 (2) の確認用・一時的)は、2026-12-09 に外した
// (DESIGN.md 4.7)。外したあとも、付けても本物の株のままで、帯も出ないことを確かめる。

import { expect, test } from "@playwright/test";
import { open } from "./helpers.js";

for (const url of ["/?demo=shapes", "/#demo=shapes"]) {
  test(`${url} を付けても架空の株にならない(デモは外した)`, async ({ page }) => {
    const opened = await open(page, url);
    await expect(page.getByTestId("demo-banner")).toHaveCount(0);
    const ids = await page
      .locator('[data-testid="bacteria"] li')
      .evaluateAll((lis: HTMLElement[]) => lis.map((li) => li.dataset.strain ?? ""));
    expect(ids.length).toBeGreaterThan(0);
    expect(ids.some((id) => id.startsWith("test-fictional-"))).toBe(false);
    await expect(page.getByTestId("build-info")).not.toContainText("架空");
    expect(opened.errors).toEqual([]);
  });
}
