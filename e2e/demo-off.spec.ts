// 架空の10株(?demo=many)は、ブランチのプレビューのビルドだけに入る(P5-1 の確認用・一時的。DESIGN.md 4.7)。
// 画面のテストのビルドはブランチ名なし(手元・main と同じ)なので、付けても本物の株のままで、帯も出ない。

import { expect, test } from "@playwright/test";
import { open } from "./helpers.js";

for (const url of ["/?demo=many", "/#demo=many"]) {
  test(`main・手元のビルドでは ${url} を付けても架空の10株にならない`, async ({ page }) => {
    const opened = await open(page, url);
    await expect(page.getByTestId("demo-banner")).toHaveCount(0);
    const ids = await page.locator('[data-testid="bacteria"] li').evaluateAll((lis) => lis.map((li) => li.textContent));
    expect(ids.join(" ")).not.toContain("Ficto");
    await expect(page.getByTestId("build-info")).not.toContainText("架空");
    expect(opened.errors).toEqual([]);
  });
}
