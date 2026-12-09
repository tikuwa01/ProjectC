// タスク5.5a: 全遺伝子の詳細(試行)の見せ方と、出典とライセンスの欄。
// 本物の Supabase にはつながず、偽の保存先(E2E_SUPABASE)への通信を差し替えて試す。

import { expect, type Page, test } from "@playwright/test";
import { E2E_SUPABASE, MG, open } from "./helpers.js";

const f = (field: string, value: unknown, extra = {}) => ({
  field,
  value,
  source_db: "uniprot",
  source_id: "Q6YRR6",
  source_release: "2026_04",
  retrieved_at: "2026-12-06T12:00:00Z",
  method: "verbatim",
  derived_from: null,
  check: "unchecked",
  ...extra,
});

async function serveFields(page: Page, fields: unknown[]) {
  await page.route(`${E2E_SUPABASE}/**`, (route) =>
    route.fulfill({ json: route.request().url().includes("/gene_annotation_fields") ? fields : [] }),
  );
}

test.describe("全遺伝子の詳細の見せ方(タスク5.5a)", () => {
  test("UniProt がない遺伝子: NCBI の産物名だけを出す(タグなし)", async ({ page }) => {
    await serveFields(page, [
      f("product_ncbi", "tRNA-Leu", { source_db: "ncbi", source_id: "NC_000913.3", source_release: "2026-09-02" }),
    ]);
    await open(page, `/?strain=${MG}&gene=b0002`, { supabase: "own" });
    const sec = page.getByTestId("annotation");
    await expect(sec).toContainText("自動収集");
    // 予定②(SPEC.md 4章 F-03): 名前に出典の印を付ける(「NCBI の産物名:」の見出しから変えた)
    await expect(page.getByTestId("annotation-name")).toHaveText("tRNA-Leu NCBI");
    await expect(sec.locator(".gene-panel-chip")).toHaveCount(0);
    await expect(page.getByTestId("annotation-sources")).toContainText("NCBI RefSeq NC_000913.3");
    await expect(page.getByTestId("annotation-reviewed")).toHaveCount(0);
  });

  test("TrEMBL の印、未分類のタグの説明、同じ配列のコピー", async ({ page }) => {
    await serveFields(page, [
      f("uniprot_id", "Q6YRR6"),
      f("uniprot_reviewed", false),
      f("protein_name_en", "Slr6029 protein"),
      f("uniprot_shared_loci", ["slr6029"]),
      f("role_tags", ["未分類"], { source_db: "derived", method: "mapped" }),
    ]);
    await open(page, `/?strain=${MG}&gene=b0002`, { supabase: "own" });
    await expect(page.getByTestId("annotation-reviewed")).toHaveText("(UniProt: TrEMBL・機械の注釈)");
    await expect(page.getByTestId("annotation-shared")).toHaveText(
      "このタンパク質の UniProt の項目は、slr6029 と共通です(同じ配列のコピー)。",
    );
    const chip = page.getByTestId("annotation").locator(".gene-panel-chip", { hasText: "未分類" });
    await expect(chip).toHaveAttribute("title", /タグにできるキーワードや GO がありません/);
  });

  // 予定②(SPEC.md 4章 F-03): 要約がないだけでは「詳細はまだありません。」を出さない(行が1つもない遺伝子だけ)
  test("名前と UniProt だけの詳細(P5): 名前・UniProt のリンク。「詳細はまだありません。」は出さない", async ({
    page,
  }) => {
    await serveFields(page, [
      f("uniprot_id", "P05648"),
      f("uniprot_reviewed", true),
      f("protein_name_en", "Chromosomal replication initiator protein DnaA"),
    ]);
    await open(page, `/?strain=${MG}&gene=b0002`, { supabase: "own" });
    const sec = page.getByTestId("annotation");
    await expect(sec).toContainText("Chromosomal replication initiator protein DnaA");
    await expect(page.getByTestId("gene-panel")).not.toContainText("詳細はまだありません");
    await expect(page.getByTestId("gene-panel-neighbor-note")).toHaveCount(0);
    await expect(page.getByTestId("uniprot-link")).toHaveAttribute(
      "href",
      "https://www.uniprot.org/uniprotkb/P05648/entry#structure",
    );
  });

  test("要約のある周辺の遺伝子: 要約を出し、「詳細はまだありません。」は出さない。UniProt のリンクも出る", async ({
    page,
  }) => {
    await serveFields(page, [
      f("uniprot_id", "P05648"),
      f("protein_name_en", "X"),
      f("summary_ja", "複製を始める。", { source_db: "derived", method: "auto_summary", source_id: null }),
    ]);
    await open(page, `/?strain=${MG}&gene=b0002`, { supabase: "own" });
    await expect(page.getByTestId("annotation")).toContainText("複製を始める。");
    await expect(page.getByTestId("annotation-no-summary")).toHaveCount(0);
    await expect(page.getByTestId("uniprot-link")).toBeVisible();
  });

  test("GO から付いたタグ(Q-24): キーワードのタグと並べて「GO から」の印と説明を出し、「未分類」は出さない", async ({
    page,
  }) => {
    await serveFields(page, [
      f("protein_name_en", "X"),
      f("role_tags", ["酵素(その他)"], { source_db: "derived", method: "mapped", derived_from: "keywords" }),
      f("role_tags_go", ["輸送"], { source_db: "derived", method: "mapped", derived_from: "go_ids" }),
    ]);
    await open(page, `/?strain=${MG}&gene=b0002`, { supabase: "own" });
    const panel = page.getByTestId("annotation");
    await expect(panel.locator(".gene-panel-chip", { hasText: "酵素(その他)" })).toHaveCount(1);
    const go = page.getByTestId("annotation-go-tag");
    await expect(go).toHaveCount(1);
    await expect(go).toContainText("輸送");
    await expect(go).toContainText("GO から");
    await expect(go).toHaveAttribute("title", /GO から付けたタグ/);
    await expect(page.getByTestId("annotation-go-note")).toBeVisible();
    await expect(panel.locator(".gene-panel-chip", { hasText: "未分類" })).toHaveCount(0);
  });

  test("未分類で GO から付いたタグがあるとき、「未分類」は出さない", async ({ page }) => {
    await serveFields(page, [
      f("role_tags", ["未分類"], { source_db: "derived", method: "mapped", derived_from: "keywords" }),
      f("role_tags_go", ["呼吸"], { source_db: "derived", method: "mapped", derived_from: "go_ids" }),
    ]);
    await open(page, `/?strain=${MG}&gene=b0002`, { supabase: "own" });
    await expect(page.getByTestId("annotation-go-tag")).toContainText("呼吸");
    await expect(page.getByTestId("annotation").locator(".gene-panel-chip", { hasText: "未分類" })).toHaveCount(0);
  });

  test("UniProt から取った名前(Q-30): 黄色ブドウ球菌の spa は出どころの一言と「病原性・毒素」。NCBI の名前(dnaA)には一言を出さない", async ({
    page,
  }) => {
    await serveFields(page, [
      f("uniprot_id", "P02976"),
      f("uniprot_reviewed", true),
      f("protein_name_en", "Immunoglobulin G-binding protein A"),
      f("role_tags", ["病原性・毒素"], { source_db: "derived", method: "mapped", derived_from: "keywords" }),
    ]);
    await open(page, "/?strain=saureus-nctc8325&gene=SAOUHSC_00069", { supabase: "own" });
    await expect(page.getByTestId("gene-panel")).toContainText("spa");
    await expect(page.getByTestId("gene-panel-symbol-source")).toHaveText(
      "名前は UniProt から(NCBI に遺伝子名がないため)",
    );
    await expect(page.getByTestId("annotation").locator(".gene-panel-chip", { hasText: "病原性・毒素" })).toHaveCount(
      1,
    );
    await open(page, "/?strain=saureus-nctc8325&gene=SAOUHSC_00001", { supabase: "own" });
    await expect(page.getByTestId("gene-panel")).toContainText("dnaA");
    await expect(page.getByTestId("gene-panel-symbol-source")).toHaveCount(0);
  });

  test("UniProt から取った名前(Q-30): PCC 7942 の kaiA は出どころの一言と「概日時計」。NCBI の名前(dnaN)には一言を出さない", async ({
    page,
  }) => {
    await serveFields(page, [
      f("uniprot_id", "Q79PF6"),
      f("uniprot_reviewed", true),
      f("protein_name_en", "Circadian clock oscillator protein KaiA"),
      f("role_tags", ["概日時計"], { source_db: "derived", method: "mapped", derived_from: "keywords" }),
    ]);
    await open(page, "/?strain=synechococcus-pcc7942&gene=Synpcc7942_1218", { supabase: "own" });
    await expect(page.getByTestId("gene-panel")).toContainText("kaiA");
    await expect(page.getByTestId("gene-panel-symbol-source")).toHaveText(
      "名前は UniProt から(NCBI に遺伝子名がないため)",
    );
    await expect(page.getByTestId("annotation").locator(".gene-panel-chip", { hasText: "概日時計" })).toHaveCount(1);
    await open(page, "/?strain=synechococcus-pcc7942&gene=Synpcc7942_0001", { supabase: "own" });
    await expect(page.getByTestId("gene-panel")).toContainText("dnaN");
    await expect(page.getByTestId("gene-panel-symbol-source")).toHaveCount(0);
  });

  test("Swiss-Prot の印", async ({ page }) => {
    await serveFields(page, [f("protein_name_en", "X"), f("uniprot_reviewed", true)]);
    await open(page, `/?strain=${MG}&gene=b0002`, { supabase: "own" });
    await expect(page.getByTestId("annotation-reviewed")).toHaveText("(UniProt: Swiss-Prot・人が確かめた項目)");
  });
});

test.describe("出典とライセンス(DATA_SOURCES.md 3章)", () => {
  test("右下のリンクで開き、UniProt・GO・NCBI の表示と免責があり、閉じられる", async ({ page }) => {
    await open(page);
    const dialog = page.getByTestId("credits");
    await expect(dialog).toBeHidden();
    await page.getByTestId("credits-open").click();
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("CC BY 4.0");
    await expect(dialog).toContainText("UniProt: the Universal Protein Knowledgebase in 2025");
    await expect(dialog).toContainText("The Gene Ontology knowledgebase in 2026");
    await expect(dialog).toContainText("Ashburner et al.");
    await expect(dialog).toContainText(
      "UniProt 2026_04 に含まれる GO の注釈を使っています。GO のリリース日と DOI は、UniProt が公表していないため、記載できません。",
    );
    await expect(page.getByTestId("credits-uniprot-disclaimer")).toContainText(
      "We make no warranties regarding the correctness of the data",
    );
    await expect(
      dialog.getByRole("link", { name: "NCBI Website and Data Usage Policies and Disclaimers" }),
    ).toHaveAttribute("href", "https://www.ncbi.nlm.nih.gov/home/about/policies/");
    await page.getByTestId("credits-close").click();
    await expect(dialog).toBeHidden();
  });
});
