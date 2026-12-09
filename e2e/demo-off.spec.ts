// 架空の体の形の7株(?demo=shapes)は、ブランチのプレビューのビルドだけに入る(体の形の型 段階 (2) の確認用・一時的。
// DESIGN.md 4.7)。画面のテストのビルドはブランチ名なし(手元・main と同じ)なので、付けても本物の株のままで、帯も出ない。

import { expect, test } from "@playwright/test";
import { open } from "./helpers.js";

for (const url of ["/?demo=shapes", "/#demo=shapes"]) {
  test(`main・手元のビルドでは ${url} を付けても架空の株にならない`, async ({ page }) => {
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
