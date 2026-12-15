// P3 タスク6-1: 遺伝子を追加・補足する窓(SPEC.md 6章、docs/DESIGN.md 5.3)。
// 送り口(/api)・Turnstile・保存先(Supabase)はどれも偽物に差し替える。本物にはつながない。

import { expect, type Page, type Request, test } from "@playwright/test";
import { E2E_SUPABASE, MG, open } from "./helpers.js";

const NEW_ID = "7a1b2c3d-4e5f-4a6b-8c7d-0123456789ab";
const NOTE = {
  id: "8b1b2c3d-4e5f-4a6b-8c7d-0123456789ab",
  note: "前からある補足",
  source_note: "doi:10.0000/test",
  created_at: "2026-12-15T01:00:00+00:00",
};

interface Fake {
  status?: Record<string, unknown> | "missing";
  submit?: (body: Record<string, unknown>) => { status: number; json: Record<string, unknown> };
}

/** 偽の送り口・Turnstile・保存先。送った中身を返す */
async function serve(page: Page, fake: Fake = {}) {
  const posts: Record<string, unknown>[] = [];
  let notes: unknown[] = [NOTE];
  let visitors: unknown[] = [];
  await page.route("https://challenges.cloudflare.com/**", (r) =>
    r.fulfill({
      contentType: "text/javascript",
      body: `window.turnstile = { render(el, o) { el.textContent = "確かめ(偽物)"; setTimeout(() => o.callback("fake-token"), 0); return "w1"; }, reset() {}, remove() {} };`,
    }),
  );
  await page.route("**/api/status", (r) =>
    fake.status === "missing"
      ? r.fulfill({ status: 404, contentType: "text/html", body: "<!doctype html>" })
      : r.fulfill({ json: fake.status ?? { ready: true, preview: false, siteFull: false, siteKey: "site-key" } }),
  );
  await page.route("**/api/submit", (r) => {
    const body = r.request().postDataJSON() as Record<string, unknown>;
    posts.push(body);
    const answer = fake.submit?.(body) ?? { status: 200, json: { ok: true, id: NEW_ID, dryRun: false } };
    if (answer.json.ok && body.kind === "note") notes = [...notes, { ...NOTE, id: NEW_ID, note: "新しい補足" }];
    if (answer.json.ok && body.kind === "gene") {
      const g = body.gene as Record<string, unknown>;
      visitors = [
        {
          id: NEW_ID,
          strain_id: g.strainId,
          replicon_id: g.repliconId,
          symbol: g.symbol,
          protein_name: null,
          alias: null,
          role_tags: g.roleTags,
          description: g.description || null,
          uniprot_id: null,
          pos_start: g.start,
          pos_end: g.end,
          strand: g.strand,
          source_note: null,
          created_at: "2026-12-15T02:00:00+00:00",
        },
      ];
    }
    return r.fulfill({ status: answer.status, json: answer.json });
  });
  await page.route(`${E2E_SUPABASE}/**`, (r) => {
    const url = r.request().url();
    return r.fulfill({ json: url.includes("/visitor_notes") ? notes : url.includes("/visitor_genes") ? visitors : [] });
  });
  return posts;
}

const dialog = (page: Page) => page.getByTestId("submit-dialog");

async function openFromSearch(page: Page, query: string) {
  await page.getByTestId("search-button").click();
  await page.getByTestId("search-input").fill(query);
  await page.getByTestId("search-add").click();
  await expect(dialog(page)).toBeVisible();
}

async function fillNewGene(page: Page, symbol: string) {
  const d = dialog(page);
  await d.getByTestId("submit-symbol").fill(symbol);
  await d.getByTestId("submit-start").fill("1,200,000");
  await d.getByTestId("submit-end").fill("1200900");
  await d.getByTestId("submit-strand").selectOption("-");
  await d.getByTestId("submit-tags").getByText("輸送", { exact: true }).click();
  await d.getByTestId("submit-description").fill("テストの説明");
}

test.describe("遺伝子を追加・補足する(タスク6-1)", () => {
  test("探す → 見つかった遺伝子に補足を送る", async ({ page }) => {
    const posts = await serve(page);
    const { errors } = await open(page, "/", { supabase: "own" });
    await openFromSearch(page, "lacZ");
    const d = dialog(page);
    await expect(d.getByTestId("submit-find-input")).toHaveValue("lacZ");
    await d.locator(`.submit-hit[data-gene="init:lacZ"]`).getByTestId("submit-choose").click();
    await expect(d.getByTestId("submit-note-target")).toContainText("lacZ");
    await expect(d.getByTestId("submit-note-target")).toContainText("b0344");
    await d.getByTestId("submit-note").fill("補足のテスト");
    await d.getByTestId("submit-source").fill("https://example.org/paper");
    await expect(d.getByTestId("submit-send")).toBeEnabled();
    await d.getByTestId("submit-send").click();
    await expect(d.getByTestId("submit-done")).toContainText("送りました");
    expect(posts).toEqual([
      {
        kind: "note",
        note: {
          strainId: MG,
          locusTag: "b0344",
          visitorGeneId: "",
          note: "補足のテスト",
          sourceNote: "https://example.org/paper",
        },
        turnstileToken: "fake-token",
      },
    ]);
    await d.getByTestId("submit-close").click();
    await expect(dialog(page)).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("詳細パネル: 訪問者の補足が出て、「補足を書く」から送ると読み直す", async ({ page }) => {
    await serve(page);
    await open(page, `/?strain=${MG}&gene=init:lacZ`, { supabase: "own" });
    const notes = page.getByTestId("gene-panel-notes");
    await expect(notes.getByTestId("gene-panel-note-item")).toHaveCount(1);
    await expect(notes).toContainText("訪問者の補足・未確認");
    await expect(notes).toContainText("前からある補足");
    await expect(notes).toContainText("出典: doi:10.0000/test");
    await notes.getByTestId("gene-panel-write").click();
    const d = dialog(page);
    await expect(d.getByTestId("submit-note-target")).toContainText("lacZ");
    await expect(d.getByTestId("submit-back")).toHaveCount(0);
    await d.getByTestId("submit-note").fill("新しい補足");
    await d.getByTestId("submit-send").click();
    await expect(d.getByTestId("submit-done")).toBeVisible();
    await expect(notes.getByTestId("gene-panel-note-item")).toHaveCount(2);
    // Esc で窓だけ閉じる(地図の視点は変わらない)
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.getByTestId("map")).toHaveAttribute("data-focus", "gene:init:lacZ");
  });

  test("見つからない → 新しい遺伝子を送ると、地図で見られる", async ({ page }) => {
    const posts = await serve(page);
    const { errors } = await open(page, `/?strain=${MG}`, { supabase: "own" });
    await openFromSearch(page, "zzqNew");
    const d = dialog(page);
    await expect(d.getByTestId("submit-no-hits")).toBeVisible();
    await d.getByTestId("submit-new").click();
    await expect(d.getByTestId("submit-strain")).toHaveValue(MG);
    await expect(d.getByTestId("submit-symbol")).toHaveValue("zzqNew");
    await fillNewGene(page, "zzqNew");
    await d.getByTestId("submit-send").click();
    await expect(d.getByTestId("submit-done")).toContainText("送りました");
    expect(posts[0]).toMatchObject({
      kind: "gene",
      gene: {
        strainId: MG,
        repliconId: `${MG}:chr`,
        symbol: "zzqNew",
        roleTags: ["輸送"],
        start: 1_200_000,
        end: 1_200_900,
        strand: "-",
      },
    });
    await d.getByTestId("submit-show-new").click();
    await expect.poll(() => page.getByTestId("map").getAttribute("data-focus")).toBe(`gene:${NEW_ID}`);
    await expect(page.getByTestId("gene-panel-origin")).toHaveText("訪問者の追加・未確認");
    expect(errors).toEqual([]);
  });

  test("既にある名前・別名・番号なら送らずに知らせ、その遺伝子を見られる", async ({ page }) => {
    const posts = await serve(page);
    await open(page, `/?strain=${MG}`, { supabase: "own" });
    await openFromSearch(page, "zzq");
    const d = dialog(page);
    await d.getByTestId("submit-new").click();
    await fillNewGene(page, "LACZ");
    await d.getByTestId("submit-send").click();
    await expect(d.getByTestId("submit-message")).toContainText("lacZ");
    expect(posts).toEqual([]);
    await d.getByTestId("submit-symbol").fill("zzq1");
    await d.getByTestId("submit-alias").fill("b0344");
    await d.getByTestId("submit-send").click();
    await expect(d.getByTestId("submit-message")).toContainText("lacZ");
    await expect(d.getByTestId("submit-dup-note")).toContainText("lacZ に補足を書く");
    await d.getByTestId("submit-dup-show").click();
    await expect(dialog(page)).toHaveCount(0);
    await expect.poll(() => page.getByTestId("map").getAttribute("data-focus")).toBe("gene:init:lacZ");
  });

  test("入力の誤りは欄ごとに出し、送らない", async ({ page }) => {
    const posts = await serve(page);
    await open(page, `/?strain=${MG}`, { supabase: "own" });
    await openFromSearch(page, "zzq");
    const d = dialog(page);
    await d.getByTestId("submit-new").click();
    await d.getByTestId("submit-symbol").fill("ab cd");
    await d.getByTestId("submit-end").fill("99999999");
    await d.getByTestId("submit-description").fill("www.example.com を見て");
    await d.getByTestId("submit-uniprotId").fill("xyz");
    await d.getByTestId("submit-send").click();
    for (const f of ["symbol", "start", "end", "strand", "roleTags", "description", "uniprotId"])
      await expect(d.getByTestId(`submit-error-${f}`)).toBeVisible();
    expect(posts).toEqual([]);
    // タグは3個まで(4個目は選べない)
    const tags = d.getByTestId("submit-tags");
    for (const t of ["輸送", "翻訳", "転写"]) await tags.getByText(t, { exact: true }).click();
    await expect(tags.locator("input:not(:checked)").first()).toBeDisabled();
    // 未分類は選べない
    await expect(tags.getByText("未分類", { exact: true })).toHaveCount(0);
  });

  test("送り口の答え: 上限・試し送信・準備中・その日の受付終わり", async ({ page }) => {
    let answer = { status: 429, json: { ok: false, code: "limit_ip" } as Record<string, unknown> };
    await serve(page, { submit: () => answer });
    await open(page, `/?strain=${MG}&gene=init:lacZ`, { supabase: "own" });
    await page.getByTestId("gene-panel-write").click();
    const d = dialog(page);
    await d.getByTestId("submit-note").fill("メモ");
    await d.getByTestId("submit-send").click();
    await expect(d.getByTestId("submit-message")).toContainText("1時間に5件");
    answer = { status: 200, json: { ok: true, id: "dry-run", dryRun: true } };
    await expect(d.getByTestId("submit-send")).toBeEnabled();
    await d.getByTestId("submit-send").click();
    await expect(d.getByTestId("submit-done")).toContainText("試し送信");
    // 試し送信では読み直さない(補足は1件のまま)
    await expect(page.getByTestId("gene-panel-note-item")).toHaveCount(1);
  });

  for (const [name, status, testId] of [
    ["準備中(送り口がない)", "missing", "submit-not-ready"],
    ["準備中(秘密の値がない)", { ready: false, preview: false, siteFull: false, siteKey: null }, "submit-not-ready"],
    ["その日の受付終わり", { ready: true, preview: false, siteFull: true, siteKey: "k" }, "submit-site-full"],
  ] as const) {
    test(`${name}: 知らせを出し、送れない`, async ({ page }) => {
      await serve(page, { status: status as Fake["status"] });
      await open(page, `/?strain=${MG}&gene=init:lacZ`, { supabase: "own" });
      const requested: Request[] = [];
      page.on("request", (r) => r.url().includes("challenges.cloudflare.com") && requested.push(r));
      await page.getByTestId("gene-panel-write").click();
      const d = dialog(page);
      await expect(d.getByTestId(testId)).toBeVisible();
      await d.getByTestId("submit-note").fill("メモ");
      await expect(d.getByTestId("submit-send")).toBeDisabled();
      // 送れないときは Turnstile を読まない
      expect(requested).toEqual([]);
    });
  }

  test("プレビューでは試し送信の知らせを出す", async ({ page }) => {
    await serve(page, { status: { ready: true, preview: true, siteFull: false, siteKey: "k" } });
    await open(page, `/?strain=${MG}&gene=init:lacZ`, { supabase: "own" });
    await page.getByTestId("gene-panel-write").click();
    await expect(dialog(page).getByTestId("submit-preview")).toBeVisible();
  });

  // Q-54(2026-12-15 変更): 訪問者の追加した遺伝子にも補足を書ける。もとは「書けない」を確かめるテストだった
  test("訪問者の遺伝子にも補足を書ける(探す・詳細パネル・名前が重なったとき)", async ({ page }) => {
    const posts = await serve(page, {
      submit: (b) =>
        b.kind === "gene"
          ? { status: 409, json: { ok: false, code: "duplicate", duplicate: { id: NEW_ID } } }
          : { status: 200, json: { ok: true, id: "9c1b2c3d-4e5f-4a6b-8c7d-0123456789ab", dryRun: false } },
    });
    const VIS = {
      id: NEW_ID,
      strain_id: MG,
      replicon_id: `${MG}:chr`,
      symbol: "visQ",
      protein_name: null,
      alias: null,
      role_tags: ["輸送"],
      description: null,
      uniprot_id: null,
      pos_start: 1000,
      pos_end: 2000,
      strand: "+",
      source_note: null,
      created_at: "2026-12-15T00:00:00Z",
    };
    const noteUrls: string[] = [];
    await page.route(`${E2E_SUPABASE}/**`, (r) => {
      const url = r.request().url();
      if (url.includes("/visitor_notes")) noteUrls.push(url);
      return r.fulfill({ json: url.includes("/visitor_genes") ? [VIS] : url.includes("/visitor_notes") ? [NOTE] : [] });
    });
    const { errors } = await open(page, `/?strain=${MG}&gene=${NEW_ID}`, { supabase: "own" });
    // 詳細パネル: 訪問者の遺伝子の補足を、その id で読む
    const notes = page.getByTestId("gene-panel-notes");
    await expect(notes.getByTestId("gene-panel-note-item")).toHaveCount(1);
    expect(noteUrls.some((u) => u.includes(`visitor_gene_id=eq.${NEW_ID}`) && !u.includes("locus_tag"))).toBe(true);
    await notes.getByTestId("gene-panel-write").click();
    const d = dialog(page);
    await expect(d.getByTestId("submit-note-target")).toContainText("visQ");
    await expect(d.getByTestId("submit-note-target")).toContainText("訪問者の追加");
    await d.getByTestId("submit-note").fill("訪問者の遺伝子への補足");
    await d.getByTestId("submit-send").click();
    await expect(d.getByTestId("submit-done")).toContainText("送りました");
    expect(posts[0]).toEqual({
      kind: "note",
      note: { strainId: MG, locusTag: "", visitorGeneId: NEW_ID, note: "訪問者の遺伝子への補足", sourceNote: "" },
      turnstileToken: "fake-token",
    });
    await d.getByTestId("submit-close").click();

    // 探す: 訪問者の遺伝子にも「補足を書く」が出る
    await openFromSearch(page, "visQ");
    const hit = dialog(page).locator(`.submit-hit[data-gene="${NEW_ID}"]`);
    await expect(hit).toContainText("訪問者の追加");
    await expect(hit.getByTestId("submit-choose")).toBeVisible();

    // 名前が重なったとき(新しい遺伝子は断る): その遺伝子に補足を書く窓へ移れる
    await dialog(page).getByTestId("submit-new").click();
    await fillNewGene(page, "VISQ");
    await dialog(page).getByTestId("submit-send").click();
    await expect(dialog(page).getByTestId("submit-message")).toContainText("visQ");
    await dialog(page).getByTestId("submit-dup-note").click();
    await expect(dialog(page).getByTestId("submit-note-target")).toContainText("visQ");
    expect(posts.filter((p) => p.kind === "gene")).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("窓は画面の幅に収まる(横にはみ出さない。幅 320px でも)", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await serve(page);
    await open(page, `/?strain=${MG}`, { supabase: "own" });
    await openFromSearch(page, "zzq");
    await dialog(page).getByTestId("submit-new").click();
    const vw = page.viewportSize()!.width;
    const box = (await dialog(page).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(vw);
    const overflow = await dialog(page).evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
