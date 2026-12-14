// 画面の部品どうしが重ならないこと(DESIGN.md 4.6.6 の決まり6)。部品を足したら、ここにも足す。
// 画面の大きさはテストで決めるので、パソコンの設定だけで流す。

import { expect, type Page, test } from "@playwright/test";
import { bodyCenter, bodyRect, focus, labels, markIds, MG, open, press, settle } from "./helpers.js";

const SYN = "synechocystis-pcc6803";

const SIZES = [
  { width: 1920, height: 1080 },
  { width: 800, height: 445 },
  { width: 412, height: 839 },
  { width: 812, height: 375 },
  { width: 500, height: 900 },
  // スマートフォン横(高さ 360px。P5-1 で、一覧の体が左上の「探す」にかかったため足した)
  { width: 800, height: 360 },
];

/** 見えている固定の部品の矩形 */
async function parts(page: Page, ids: string[]) {
  const out: { id: string; x: number; y: number; w: number; h: number }[] = [];
  for (const id of ids) {
    const loc = page.getByTestId(id);
    if ((await loc.count()) === 0 || !(await loc.isVisible())) continue;
    const b = (await loc.boundingBox())!;
    out.push({ id, x: b.x, y: b.y, w: b.width, h: b.height });
  }
  return out;
}

function overlaps(list: Awaited<ReturnType<typeof parts>>): string[] {
  const bad: string[] = [];
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i]!;
      const b = list[j]!;
      if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) bad.push(`${a.id} と ${b.id}`);
    }
  return bad;
}

const CONTROLS = [
  "emphasis-toggle",
  // お気に入り(F-11。予定④): 0段目の「★」と、株の視点の「★だけ」(お気に入りがあるときだけ)
  "favorites-button",
  "fav-only",
  "back",
  "search-button",
  "tag-button",
  "display-button",
  "strain-prev",
  "strain-next",
  "scale-bar",
  "build-info",
  // 株の視点の手がかりの一言(P5-1b。狭い画面は「タグ」の段)
  "gene-hint",
  "gene-hint-narrow",
];

for (const size of SIZES) {
  test.describe(`部品が重ならない(${size.width}×${size.height})`, () => {
    test.use({ reducedMotion: "reduce", viewport: size });
    test.beforeEach(() => {
      test.skip(test.info().project.name !== "desktop", "大きさを指定するので、パソコンの設定だけで流す");
    });

    test("株の視点(タグで絞り込み中)と、詳細パネルを出したとき", async ({ page }) => {
      await open(page);
      await settle(page);
      await press(page, await bodyCenter(page, MG));
      await expect.poll(() => focus(page)).toBe(`strain:${MG}`);
      // ボタンの文字がいちばん長くなる形にする(「タグ 1・ヒット 3」「名前: タンパク質名」)
      await page.getByTestId("tag-button").click();
      await page.locator('.tag-chip[data-tag="DNA複製"]').click();
      await page.getByTestId("tag-close").click();
      await page.getByTestId("display-button").click();
      await page.locator('.display-option[data-mode="protein"]').click();
      await settle(page);
      expect(overlaps(await parts(page, CONTROLS))).toEqual([]);

      // 遺伝子の下見で詳細パネルを出す。絞り込みのヒットのラベルは、置けなければボタンの下にも出る
      // (SPEC.md 4章 P4 タスクB)ので、ボタンの下のものは押さない
      const buttons = await parts(page, CONTROLS);
      const l = (await labels(page)).find(
        (x) =>
          x.symbols.length === 1 &&
          !buttons.some((b) => x.x >= b.x && x.x <= b.x + b.w && x.y >= b.y && x.y <= b.y + b.h),
      )!;
      await press(page, l);
      await expect(page.getByTestId("gene-panel")).toBeVisible();
      await page.waitForTimeout(300);
      // 縮尺(スマートフォンではパネルの上へ動く)とビルド情報(小さな文字)は、パネルが上に重なってよい
      const withPanel = CONTROLS.filter((c) => c !== "scale-bar" && c !== "build-info");
      expect(overlaps(await parts(page, [...withPanel, "gene-panel"]))).toEqual([]);
    });

    test("お気に入りがあるとき: 「★」「★だけ」がほかの部品と重ならず、44px 以上で押せる。★ の窓は画面の中", async ({
      page,
    }) => {
      const T = "2026-12-09T01:00:00.000Z";
      const items = ["b0344", "b2699", "b3702"].map((locusTag) => ({
        strainId: MG,
        locusTag,
        symbol: "",
        addedAt: T,
        updatedAt: T,
        memo: "",
      }));
      await page.addInitScript((data) => localStorage.setItem("projectc.personal.v1", JSON.stringify(data)), {
        version: 1,
        lastExportAt: null,
        dirty: true,
        items,
      });
      await open(page, `/?strain=${MG}&tags=dna-replication`);
      await settle(page);
      await page.getByTestId("display-button").click();
      await page.locator('.display-option[data-mode="protein"]').click();
      await settle(page);
      await expect(page.getByTestId("fav-only")).toBeVisible();
      expect(overlaps(await parts(page, CONTROLS))).toEqual([]);
      // 押せる所(::after で広げた分を足す)
      for (const id of ["favorites-button", "fav-only"]) {
        const hit = await page.getByTestId(id).evaluate((el) => {
          const r = el.getBoundingClientRect();
          const a = getComputedStyle(el, "::after");
          const grow = (v: string) => (a.content !== "none" && a.position === "absolute" ? -parseFloat(v) || 0 : 0);
          return {
            w: r.width + grow(a.left) + grow(a.right),
            h: r.height + grow(a.top) + grow(a.bottom),
          };
        });
        expect(Math.min(hit.w, hit.h), id).toBeGreaterThanOrEqual(44);
      }
      await page.getByTestId("favorites-button").click();
      const p = (await page.getByTestId("favorites-panel").boundingBox())!;
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.x + p.width).toBeLessThanOrEqual(size.width + 0.5);
      expect(p.y + p.height).toBeLessThanOrEqual(size.height + 0.5);
    });

    test("遺伝子強調モード(F-10): 0段目と、縮尺の横の注記が、ほかの部品と重ならない", async ({ page }) => {
      await open(page);
      await settle(page);
      await page.getByTestId("mode-emphasis").click();
      await press(page, await bodyCenter(page, MG));
      await expect.poll(() => focus(page)).toBe(`strain:${MG}`);
      await page.getByTestId("tag-button").click();
      await page.locator('.tag-chip[data-tag="DNA複製"]').click();
      await page.getByTestId("tag-close").click();
      await settle(page);
      await expect(page.getByTestId("emphasis-note")).toBeVisible();
      expect(overlaps(await parts(page, CONTROLS))).toEqual([]);
      // 遺伝子の視点(パネルつき)
      // 部品にかからない所の名前(ヒットの名前は重なっても出るので、左上の部品の下にあることがある)
      const l = (await labels(page)).find(
        (x) =>
          x.symbols.length === 1 &&
          /^[①-⑳]/u.test(x.text) &&
          x.box.y > 180 &&
          x.box.y + x.box.h < size.height - 60 &&
          x.box.x > 10 &&
          x.box.x + x.box.w < size.width - 10,
      )!;
      await press(page, l);
      await page.getByTestId("gene-panel-focus").click();
      await expect.poll(() => focus(page)).toMatch(/^gene:/);
      await settle(page);
      const withPanel = CONTROLS.filter((c) => c !== "scale-bar" && c !== "build-info");
      expect(overlaps(await parts(page, [...withPanel, "gene-panel"]))).toEqual([]);
    });

    test("一覧と遺伝子の視点でも重ならない。「探す」の窓は、画面の中に収まる", async ({ page }) => {
      await open(page);
      await settle(page);
      expect(overlaps(await parts(page, CONTROLS))).toEqual([]);
      // 遺伝子の視点(「戻る」がいちばん長い「‹ E. coli K-12 MG1655」になる)
      await open(page, `/?strain=${MG}&gene=b2231`);
      await settle(page);
      const withPanel = CONTROLS.filter((c) => c !== "scale-bar" && c !== "build-info");
      expect(overlaps(await parts(page, [...withPanel, "gene-panel"]))).toEqual([]);
      // 「探す」の窓(一時的な窓なので、ほかの部品の上に重なってよい。画面からはみ出さないこと)
      await page.getByTestId("search-button").click();
      await page.getByTestId("search-input").fill("rec");
      const box = (await page.getByTestId("search-popup").boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(size.width);
      expect(box.y + box.height).toBeLessThanOrEqual(size.height);
    });

    test("探す文字の札(長い文字)と、多すぎるときの知らせが、ほかの部品と重ならない", async ({ page }) => {
      await open(page, `/?strain=${MG}`);
      await settle(page);
      await page.getByTestId("search-button").click();
      await page.getByTestId("search-input").fill("DNAジャイレース");
      await page.keyboard.press("Escape");
      await settle(page);
      await expect(page.getByTestId("search-chip")).toBeVisible();
      expect(overlaps(await parts(page, [...CONTROLS, "search-clear"]))).toEqual([]);
      // 遺伝子の視点(「戻る」が長い)でも
      await open(page, `/?strain=${MG}&gene=b2231`);
      await settle(page);
      await page.getByTestId("search-button").click();
      await page.getByTestId("search-input").fill("b");
      await expect(page.getByTestId("search-too-many-status")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("search-too-many")).toBeVisible();
      const withPanel = CONTROLS.filter((c) => c !== "scale-bar" && c !== "build-info");
      expect(overlaps(await parts(page, [...withPanel, "search-clear", "search-too-many", "gene-panel"]))).toEqual([]);
    });

    test("地図のラベルと株の名前が、部品・詳細パネル・ほかのラベルと重ならない(P4 タスクB)", async ({ page }) => {
      const check = async (where: string, extra: string[] = []) => {
        await settle(page);
        await page.waitForTimeout(300);
        // 縮尺は L 字の中が空いているので、線だけを見る(ラベルも線と文字だけを避ける)
        const ui = await parts(page, [
          ...CONTROLS.filter((c) => c !== "scale-bar"),
          "scale-bar-vertical",
          "scale-bar-horizontal",
          ...extra,
        ]);
        const ls = (await labels(page)).filter((l) => !l.focused);
        const boxes = ls.map((l) => ({ id: `ラベル ${l.text}`, x: l.box.x, y: l.box.y, w: l.box.w, h: l.box.h }));
        const names = await page.locator('[data-testid="bacteria"] li').evaluateAll((lis: HTMLElement[]) =>
          lis
            .filter((li) => li.dataset.nameBox)
            .map((li) => {
              const [x, y, w, h] = li.dataset.nameBox!.split(",").map(Number);
              return { id: `株の名前 ${li.dataset.name}`, x: x!, y: y!, w: w!, h: h! };
            }),
        );
        const all = [...boxes, ...names];
        // ラベル・名前どうし、ラベル・名前と部品(部品どうしは上のテストで見る)
        const bad = overlaps([...all, ...ui]).filter(
          (p) => !ui.some((u) => p.startsWith(u.id) && ui.some((v) => p.endsWith(v.id))),
        );
        expect(bad, where).toEqual([]);
        // 画面からはみ出さない
        for (const b of all) {
          expect(b.x, `${where}: ${b.id}`).toBeGreaterThanOrEqual(0);
          expect(b.x + b.w, `${where}: ${b.id}`).toBeLessThanOrEqual(size.width);
        }
      };
      await open(page);
      await check("一覧");
      // 一覧: 菌の体は画面の部品にかからない。株の中身(遺伝子のラベル・目盛り)は出さない(P5-1、A案)
      const ui = await parts(page, CONTROLS);
      const bodies = [];
      for (const id of [MG, SYN]) {
        const [x, y, w, h] = await bodyRect(page, id);
        bodies.push({ id: `体 ${id}`, x: x!, y: y!, w: w!, h: h! });
      }
      expect(overlaps([...bodies, ...ui]).filter((p) => p.startsWith("体"))).toEqual([]);
      expect(await labels(page)).toEqual([]);
      expect(await markIds(page)).toEqual([]);
      // 株の視点(絞り込みなし): 遺伝子は出ず、手がかりの一言が部品と重ならない
      await open(page, `/?strain=${MG}`);
      await check("MG1655 の株の視点(絞り込みなし)");
      expect(await labels(page)).toEqual([]);
      // タグで出したヒットの名前(P5-1b)。ヒットが50個以下だと、ヒットの名前は置けなくても重ねて出す決まり
      // (SPEC.md 4章)なので、ここでは50個を超えるタグ(輸送)で、置き場所の決まりを確かめる
      await open(page, `/?strain=${MG}&tags=transport`);
      await check("MG1655 の株の視点(タグ「輸送」)");
      await open(page, `/?strain=${SYN}&tags=transport`);
      await check("PCC 6803 の株の視点(タグ「輸送」)");
      // 下見で詳細パネルを出す(パネルにかかる名前は出さない)
      const l = (await labels(page)).find((x) => x.symbols.length === 1)!;
      await press(page, l);
      await expect(page.getByTestId("gene-panel")).toBeVisible();
      await check("PCC 6803 の株の視点(詳細パネルつき)", ["gene-panel"]);
      await open(page, `/?strain=${MG}&gene=b2231`);
      await check("MG1655 の遺伝子の視点", ["gene-panel"]);
    });
  });
}

// 一覧の株の名前と折り返し(2026-12-08、SPEC.md 4章): 狭い画面(幅 600px 未満)は1行に最大3株、
// 広い画面は最大5株。どの画面でも、使える株の名前は全部出る(球菌の株も)
/** 一覧の株の数 n を、画面の幅で何行に並べるか(狭い画面は1行に最大3株、広い画面は最大5株。src/model/layout.ts の listRows) */
const rowsFor = (n: number, width: number) => Math.ceil(n / (width < 600 ? 3 : 5));

for (const size of [
  { width: 390, height: 844 },
  { width: 320, height: 640 },
  { width: 1280, height: 800 },
]) {
  test.describe(`一覧の株の名前(${size.width}×${size.height})`, () => {
    test.use({ reducedMotion: "reduce", viewport: { width: size.width, height: size.height } });
    test.beforeEach(() => {
      test.skip(test.info().project.name !== "desktop", "大きさを指定するので、パソコンの設定だけで流す");
    });

    test(`${size.width < 600 ? "1行に3株まで" : "1行に5株まで"}で並び、使える株の名前が全部出る`, async ({ page }) => {
      await open(page);
      await settle(page);
      const items = await page.locator('[data-testid="bacteria"] li').evaluateAll((lis: HTMLElement[]) =>
        lis.map((li) => ({
          text: li.textContent ?? "",
          name: li.dataset.name ?? "",
          y: Number((li.dataset.body ?? "").split(",")[1]),
        })),
      );
      expect(new Set(items.map((i) => Math.round(i.y))).size).toBe(rowsFor(items.length, size.width));
      const real = items.filter((i) => !i.text.includes("準備中"));
      expect(real.length).toBeGreaterThanOrEqual(4);
      for (const i of real) expect(i.name, i.text).not.toBe("");
    });
  });
}

test.describe("画面を回して幅が 600px をまたぐと、並べ直して URL の場所を開き直す(2026-12-08)", () => {
  test.use({ reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
  test.beforeEach(() => {
    test.skip(test.info().project.name !== "desktop", "大きさを指定するので、パソコンの設定だけで流す");
  });

  test("株の視点のまま、一覧は広い画面の並び(1行に5株まで)に変わる", async ({ page }) => {
    await open(page, `/?strain=${SYN}`);
    await expect.poll(() => focus(page)).toBe(`strain:${SYN}`);
    await settle(page);
    await page.setViewportSize({ width: 844, height: 390 });
    await expect.poll(() => focus(page)).toBe(`strain:${SYN}`);
    await settle(page);
    expect(page.url()).toContain(`strain=${SYN}`);
    const ys = await page
      .locator('[data-testid="bacteria"] li')
      .evaluateAll((lis: HTMLElement[]) => lis.map((li) => Math.round(Number((li.dataset.body ?? "").split(",")[1]))));
    expect(new Set(ys).size).toBe(rowsFor(ys.length, 844));
  });
});

// PR #23 の不具合(2026-12-08): 幅をだんだん変えて 600px をまたぐと、またいだ時点の倍率のまま残り、
// 一覧が画面からはみ出した。画面の大きさが変わったら、読み込み直したときと同じ大きさと位置になる(SPEC.md 4章)
test.describe("一覧を開いたまま幅を変えても、全株が画面に収まる(2026-12-08)", () => {
  test.use({ reducedMotion: "reduce", viewport: { width: 1280, height: 800 } });
  test.beforeEach(() => {
    test.skip(test.info().project.name !== "desktop", "大きさを指定するので、パソコンの設定だけで流す");
  });

  /** 株ごとの枠(体)が、画面の幅と高さの中にあるか。はみ出した株を返す */
  async function outside(page: Page, width: number, height: number) {
    const rects = await page
      .locator('[data-testid="bacteria"] li')
      .evaluateAll((lis: HTMLElement[]) =>
        lis.map((li) => ({ id: li.dataset.strain ?? "", r: (li.dataset.body ?? "").split(",").map(Number) })),
      );
    expect(rects.length).toBeGreaterThanOrEqual(5);
    return rects
      .filter(({ r: [x, y, w, h] }) => x! < 0 || y! < 0 || x! + w! > width || y! + h! > height)
      .map(({ id }) => id);
  }

  /** 幅を、指でつまんで動かすように少しずつ変える(1回で変えると、またいだときの作り直しだけで済んでしまう) */
  async function resizeStepwise(page: Page, widths: number[], height: number) {
    for (const width of widths) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    }
    await settle(page);
  }

  async function camera(page: Page) {
    return (await page.getByTestId("map").getAttribute("data-camera"))!.split(",").map(Number);
  }

  for (const step of [true, false]) {
    test(`広い画面 → 390px(${step ? "少しずつ" : "1回で"})`, async ({ page }) => {
      await open(page);
      await settle(page);
      await resizeStepwise(page, step ? [1000, 800, 700, 620, 590, 500, 420, 390] : [390], 844);
      expect(await focus(page)).toBe("list");
      expect(await outside(page, 390, 844)).toEqual([]);
      const ys = await page
        .locator('[data-testid="bacteria"] li')
        .evaluateAll((lis: HTMLElement[]) =>
          lis.map((li) => Math.round(Number((li.dataset.body ?? "").split(",")[1]))),
        );
      expect(new Set(ys).size).toBe(rowsFor(ys.length, 390));
      // 読み込み直したときと同じカメラ
      const before = await camera(page);
      await page.reload();
      await settle(page);
      const after = await camera(page);
      for (let i = 0; i < 3; i++) expect(before[i]).toBeCloseTo(after[i]!, 3);
    });

    test(`390px → 広い画面(${step ? "少しずつ" : "1回で"})`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await open(page);
      await settle(page);
      await resizeStepwise(page, step ? [420, 500, 590, 620, 700, 800, 1000, 1280] : [1280], 800);
      expect(await outside(page, 1280, 800)).toEqual([]);
      const ys = await page
        .locator('[data-testid="bacteria"] li')
        .evaluateAll((lis: HTMLElement[]) =>
          lis.map((li) => Math.round(Number((li.dataset.body ?? "").split(",")[1]))),
        );
      expect(new Set(ys).size).toBe(rowsFor(ys.length, 1280));
      const before = await camera(page);
      await page.reload();
      await settle(page);
      const after = await camera(page);
      for (let i = 0; i < 3; i++) expect(before[i]).toBeCloseTo(after[i]!, 3);
    });
  }

  test("手で寄せたあとは、幅を変えてもその倍率を保つ", async ({ page }) => {
    await open(page);
    await settle(page);
    await page.mouse.move(640, 600);
    for (let i = 0; i < 3; i++) await page.mouse.wheel(0, -60);
    await settle(page);
    await expect.poll(async () => (await camera(page))[2]).toBeGreaterThan(0.75);
    const k = (await camera(page))[2]!;
    await page.setViewportSize({ width: 1000, height: 800 });
    await settle(page);
    expect((await camera(page))[2]).toBeCloseTo(k, 6);
  });
});

// 右下の行(「出典とライセンス」・版)は、1行のまま、縮尺やほかの部品と重ならない(2026-12-10 公開の準備)。
// 版の文字はビルドで変わるので、本番の長さ(「main @ 1234567」)に置き換えて測る。
for (const size of [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
]) {
  test.describe(`右下の行(${size.width}×${size.height})`, () => {
    test.use({ reducedMotion: "reduce", viewport: size });
    test.beforeEach(() => {
      test.skip(test.info().project.name !== "desktop", "大きさを指定するので、パソコンの設定だけで流す");
    });

    const check = async (page: Page, where: string) => {
      await settle(page);
      await page.getByTestId("build-info").evaluate((el) => {
        const last = el.lastChild;
        if (last && last.nodeType === Node.TEXT_NODE) last.textContent = "main @ 1234567";
      });
      const info = (await page.getByTestId("build-info").boundingBox())!;
      const line = await page.getByTestId("credits-open").evaluate((el) => el.getBoundingClientRect().height);
      // 折り返さない(行の高さはリンク1つ分)
      expect(info.height, `${where}: 折り返し`).toBeLessThanOrEqual(line + 1);
      expect(info.x, `${where}: 左にはみ出さない`).toBeGreaterThanOrEqual(0);
      expect(overlaps(await parts(page, CONTROLS)), where).toEqual([]);
      // 縮尺は L 字の線だけでも確かめる
      expect(
        overlaps(await parts(page, ["build-info", "scale-bar-vertical", "scale-bar-horizontal"])),
        `${where}: 縮尺`,
      ).toEqual([]);
    };

    test("一覧・株の視点(タグ)・遺伝子の視点", async ({ page }) => {
      await open(page);
      await check(page, "一覧");
      await open(page, `/?strain=${MG}&tags=dna-replication`);
      await check(page, "株の視点");
      await open(page, `/?strain=${SYN}`);
      await check(page, "PCC 6803 の株の視点");
      // 遺伝子の視点(詳細パネルが開いている間)は、右下の行を隠す(2026-12-14。パネルの文字に重なるため)
      await open(page, `/?strain=${MG}&gene=b2231`);
      await settle(page);
      await expect(page.getByTestId("build-info")).toBeHidden();
    });
  });
}
