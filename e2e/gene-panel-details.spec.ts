// 予定②: 詳細パネルに、持っている情報(NCBI の産物名・EC・キーワード・GO)を出す(SPEC.md 4章 F-03・Q-36)。
// 保存先の答えは、本物の全遺伝子の詳細(data/annotations/*/annotations.json)のその遺伝子の行をそのまま使う。
// 5株とも同じ決まりで出ることを確かめる(株や遺伝子の種類で分けない)。

import { readdirSync, readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { E2E_SUPABASE, MG, open } from "./helpers.js";

interface Field {
  field: string;
  value: unknown;
  sourceDb: string;
  sourceId: string | null;
  sourceRelease: string | null;
  retrievedAt: string | null;
  method: string;
  derivedFrom: string | null;
  check: string;
}

/** 全遺伝子の詳細のファイルから、その遺伝子の行(保存先と同じ形)を作る */
function realRows(strain: string, locus: string): unknown[] {
  for (const dir of readdirSync("data/annotations")) {
    let file: string;
    try {
      file = readFileSync(`data/annotations/${dir}/annotations.json`, "utf8");
    } catch {
      continue;
    }
    const gene = (JSON.parse(file) as { genes: { strainId: string; locusTag: string; fields: Field[] }[] }).genes.find(
      (g) => g.strainId === strain && g.locusTag === locus,
    );
    if (gene)
      return gene.fields.map((x) => ({
        field: x.field,
        value: x.value,
        source_db: x.sourceDb,
        source_id: x.sourceId,
        source_release: x.sourceRelease,
        retrieved_at: x.retrievedAt,
        method: x.method,
        derived_from: x.derivedFrom,
        check: x.check,
      }));
  }
  throw new Error(`${strain}/${locus} が全遺伝子の詳細にない`);
}

async function serve(page: Page, rows: unknown[]) {
  await page.route(`${E2E_SUPABASE}/**`, (route) =>
    route.fulfill({ json: route.request().url().includes("/gene_annotation_fields") ? rows : [] }),
  );
}

async function openGene(page: Page, strain: string, locus: string, rows = realRows(strain, locus)) {
  await serve(page, rows);
  await open(page, `/?strain=${strain}&gene=${locus}`, { supabase: "own" });
  await expect(page.getByTestId("gene-panel")).toBeVisible();
}

const P6803 = "synechocystis-pcc6803";

test.describe("詳細パネルに持っている情報を出す(予定②)", () => {
  test("MG1655 thrA: 名前(UniProt が主、NCBI が副)・EC・キーワード・GO(種類ごと、5件を超える分は「ほか n 件」)", async ({
    page,
  }) => {
    await openGene(page, MG, "b0002");
    await expect(page.getByTestId("annotation-name")).toHaveText(
      "Bifunctional aspartokinase/homoserine dehydrogenase 1 UniProt",
    );
    await expect(page.getByTestId("annotation-alt-name")).toHaveText(
      "NCBI の名前: fused aspartate kinase/homoserine dehydrogenase 1 NCBI",
    );
    await expect(page.getByTestId("annotation-ec")).toContainText("2.7.2.4, 1.1.1.3");
    const kw = page.getByTestId("annotation-keywords");
    await expect(kw).toContainText("Amino-acid biosynthesis");
    await expect(kw).not.toContainText("Reference proteome");
    const go = page.getByTestId("annotation-go");
    await expect(go.getByTestId("source-mark")).toHaveText("GO");
    await expect(page.getByTestId("annotation-go-source")).toContainText("自動付与(電子的な注釈)を含み");
    await expect(page.getByTestId("annotation-go-source")).toContainText("証拠コード");
    await expect(page.getByTestId("annotation-sources")).toContainText(
      "Gene Ontology(UniProt 2026_04 の項目に載っているもの。",
    );
    // 分子機能は 6件: 5件を出し、残り1件は「ほか 1 件」
    const f = page.getByTestId("annotation-go-F");
    await expect(f.locator(".gene-panel-go-list").first().locator("li")).toHaveCount(5);
    await expect(f.getByTestId("annotation-go-more").locator("summary")).toHaveText("ほか 1 件");
    await expect(page.getByTestId("annotation-go-P").getByTestId("annotation-go-more")).toHaveCount(0);
    // GO の ID は小さな文字で見える(title だけにしない)
    await expect(f.locator(".gene-panel-go-id").first()).toBeVisible();
    await expect(f.locator(".gene-panel-go-id").first()).toHaveText(/^GO:\d{7}$/);
    await expect(page.getByTestId("gene-panel")).not.toContainText("詳細はまだありません");
    await expect(page.getByTestId("annotation-unknown")).toHaveCount(0);
  });

  test("PCC 6803 slr1315(染色体): おうむ返しの「Slr1315 protein」より NCBI の産物名を主にする(Q-36)", async ({
    page,
  }) => {
    await openGene(page, P6803, "slr1315");
    await expect(page.getByTestId("annotation-name")).toHaveText("Uma2 family endonuclease NCBI");
    await expect(page.getByTestId("annotation-alt-name")).toHaveText("UniProt の名前: Slr1315 protein UniProt");
    // キーワードは Technical term(Reference proteome)だけなので欄を出さない
    await expect(page.getByTestId("annotation-keywords")).toHaveCount(0);
    await expect(page.getByTestId("gene-panel")).not.toContainText("詳細はまだありません");
    await expect(page.getByTestId("annotation-unknown")).toHaveCount(0);
  });

  test("PCC 6803 slr7016(プラスミド pSYSA): 名前・EC・キーワード・GO", async ({ page }) => {
    await openGene(page, P6803, "slr7016");
    await expect(page.getByTestId("annotation-name")).toHaveText("CRISPR-associated endonuclease Cas1 UniProt");
    await expect(page.getByTestId("annotation-ec")).toContainText("3.1.-.-");
    await expect(page.getByTestId("annotation-keywords")).toContainText("Antiviral defense");
    await expect(page.getByTestId("annotation-go-F")).toBeVisible();
    await expect(page.getByTestId("annotation-go-P")).toBeVisible();
  });

  test("PCC 6803 SGL_RS19675(プラスミド、UniProt なし・hypothetical): 「機能は未解明です」で、「詳細はまだありません」ではない", async ({
    page,
  }) => {
    await openGene(page, P6803, "SGL_RS19675");
    await expect(page.getByTestId("annotation-name")).toHaveText("hypothetical protein NCBI");
    await expect(page.getByTestId("annotation-unknown")).toHaveText(
      "機能は未解明です(NCBI・UniProt の名前が hypothetical など)。",
    );
    await expect(page.getByTestId("gene-panel")).not.toContainText("詳細はまだありません");
  });

  test("枯草菌 yaaC・黄色ブドウ球菌・PCC 7942 も同じ決まり", async ({ page }) => {
    // 枯草菌: UniProt も NCBI も働きを言わない名前 → 未解明の一言
    await openGene(page, "bsubtilis-168", "BSU00080");
    await expect(page.getByTestId("annotation-name")).toHaveText("Uncharacterized protein YaaC UniProt");
    await expect(page.getByTestId("annotation-alt-name")).toHaveText("NCBI の名前: hypothetical protein NCBI");
    await expect(page.getByTestId("annotation-unknown")).toBeVisible();
    // 黄色ブドウ球菌: 名前は未解明でも GO があるので一言は出さない
    await page.unrouteAll();
    await openGene(page, "saureus-nctc8325", "SAOUHSC_00003");
    await expect(page.getByTestId("annotation-go")).toBeVisible();
    await expect(page.getByTestId("annotation-unknown")).toHaveCount(0);
    // PCC 7942: 意味のある UniProt の名前を主に
    await page.unrouteAll();
    await openGene(page, "synechococcus-pcc7942", "Synpcc7942_0006");
    await expect(page.getByTestId("annotation-name")).toHaveText("DUF948 domain-containing protein UniProt");
    await expect(page.getByTestId("annotation-unknown")).toHaveCount(0);
  });

  test("行が1つもなければ「詳細はまだありません。」(未解明の一言とは別)", async ({ page }) => {
    await openGene(page, P6803, "slr1315", []);
    await expect(page.getByTestId("annotation-status")).toHaveText("詳細はまだありません。");
    await expect(page.getByTestId("annotation-unknown")).toHaveCount(0);
  });

  test("初期データ: 行がなければ今と同じ(文を出さない)。行があれば手書きの説明を残して同じ欄を足す", async ({
    page,
  }) => {
    await openGene(page, MG, "b0344", []);
    await expect(page.getByTestId("gene-panel-origin")).toHaveText("手書きの説明");
    await expect(page.getByTestId("annotation-status")).toHaveCount(0);
    await expect(page.getByTestId("annotation")).toHaveCount(0);
    await page.unrouteAll();
    // 行があるとき(提案 C、2026-12-14: 初期データ40遺伝子にも basic の行を入れた。案1)
    await openGene(page, MG, "b0344", realRows(MG, "b0344"));
    await expect(page.getByTestId("gene-panel-origin")).toHaveText("手書きの説明");
    await expect(page.getByTestId("annotation-ec")).toContainText("3.2.1.23");
    await expect(page.getByTestId("annotation-keywords")).toBeVisible();
    await expect(page.getByTestId("annotation-go")).toBeVisible();
    await expect(page.getByTestId("annotation-sources")).toBeVisible();
    // 手書きと重なるもの(自動収集の札・役割タグ・名前の行)は出さない
    const section = page.getByTestId("annotation");
    await expect(section.locator(".gene-panel-badge, .gene-panel-chip")).toHaveCount(0);
    await expect(page.getByTestId("annotation-name")).toHaveCount(0);
    await expect(page.getByTestId("annotation-alt-name")).toHaveCount(0);
    await expect(page.getByTestId("annotation-unknown")).toHaveCount(0);
    // 詳細の欄は、手書きの説明(タグ・説明などの行)の下(並び順で確かめる。スマートフォンではパネルが滑って出るので位置は測らない)
    const after = await section.evaluate((el) => {
      const rows = document.querySelector(".gene-panel-rows");
      return !!rows && (rows.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    });
    expect(after).toBe(true);
  });

  test("320px: パネルの中が横にはみ出さず、GO の ID が見える", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await openGene(page, MG, "b0002");
    const panel = page.getByTestId("gene-panel");
    const { scroll, client } = await panel.evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
    expect(scroll).toBeLessThanOrEqual(client + 1);
    await page.getByTestId("annotation-go").scrollIntoViewIfNeeded();
    await expect(page.getByTestId("annotation-go").locator(".gene-panel-go-id").first()).toBeVisible();
  });
});
