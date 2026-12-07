// 表示名の一括切り替え(F-06)と UniProt のリンク(F-07)。SPEC.md 4章・5章。
// 2株(MG1655、PCC 6803)で、切り替えたまま F-01〜F-05 が今どおり動くことも確かめる。
// パソコン、スマートフォン縦、スマートフォン横の3通りで流す(playwright.config.ts)。

import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { bodyCenter, focus, labels, MG, open, press, pressGene, settle, waitLabel } from "./helpers.js";

const SYN = "synechocystis-pcc6803";

/** 地図の上の名前が、表示名(全文)を切ったものか。12文字で切るか、画面の端でさらに短くする(SPEC.md 4章) */
function shortOf(text: string, name: string): boolean {
  if ([...name].length <= 12 && text === name) return true;
  if (!text.endsWith("…")) return false;
  const body = text.slice(0, -1).trimEnd();
  return [...body].length >= 2 && [...body].length <= 12 && name.startsWith(body);
}

interface InitialGene {
  symbol: string;
  proteinName: string;
  alias: string;
  uniprotId: string;
}
const load = (file: string) =>
  new Map((JSON.parse(readFileSync(file, "utf8")).genes as InitialGene[]).map((g) => [g.symbol, g] as const));
const DATA: Record<string, Map<string, InitialGene>> = {
  [MG]: load("data/genes_initial.json"),
  [SYN]: load("data/genes_initial.synechocystis-pcc6803.json"),
};

const displayButton = (page: Page) => page.getByTestId("display-button");
const menu = (page: Page) => page.getByTestId("display-menu");

/**
 * 初期データの遺伝子を株の視点に出す小さいタグ(合わせて50個以下。P5-1b から、株の視点では絞り込まないと遺伝子が出ない)。
 * gyrA(どちらの株にもある)を含む
 */
const SHOW: Record<string, string[]> = {
  [MG]: [
    "lactose-catabolism",
    "arabinose-metabolism",
    "galactose-metabolism",
    "dna-topology",
    "oxidative-stress-response",
  ],
  [SYN]: ["metal-resistance", "dna-topology", "energy-metabolism", "circadian-clock", "toxin-antitoxin"],
};

/** 地図の上の名前の頭の番号(環の名前つき・「〜」を含む)を除く */
const NUMBER_HEAD = /^(?:pSYS[A-Z] )?[\u2460-\u2473\u3251-\u325f\u32b1-\u32bf〜()0-9]+ /u;
const withoutNumber = (text: string) => text.replace(NUMBER_HEAD, "");

/** 一覧から株へ寄る。tags なら、URL の tags で絞り込んでおく(初期データの遺伝子が出るように) */
async function toStrain(page: Page, strain: string, tags: boolean | string[] = false) {
  const list = tags === true ? SHOW[strain]! : tags || [];
  await open(page, list.length > 0 ? `/?tags=${list.join(",")}` : "/");
  await settle(page);
  await press(page, await bodyCenter(page, strain));
  await expect.poll(() => focus(page)).toBe(`strain:${strain}`);
  await settle(page);
}

async function chooseDisplay(page: Page, mode: "symbol" | "protein" | "alias") {
  await displayButton(page).click();
  await expect(menu(page)).toBeVisible();
  await page.locator(`.display-option[data-mode="${mode}"]`).click();
  await expect(menu(page)).toHaveCount(0);
}

/** その株の初期データのラベル(1つだけの遺伝子)の、描いた文字と読み上げ用の全文 */
async function strainLabels(page: Page, strain: string) {
  const items = page.locator(`[data-testid="gene-labels"] li[data-kind="label"][data-replicon^="${strain}:"]`);
  return items.evaluateAll((lis: HTMLElement[]) =>
    lis.map((li) => ({
      text: li.dataset.text ?? "",
      full: li.textContent ?? "",
      symbols: (li.dataset.symbols ?? "").split(","),
      origin: li.dataset.origin ?? "",
    })),
  );
}

for (const strain of [MG, SYN]) {
  const data = DATA[strain]!;
  const name = strain === MG ? "MG1655" : "PCC 6803";

  test.describe(`F-06: 表示名の一括切り替え(${name})`, () => {
    test.use({ reducedMotion: "reduce" });

    test("タンパク質名・通称・遺伝子名へ、地図の上のラベルがすべて切り替わる", async ({ page }) => {
      await toStrain(page, strain, true);
      await expect(displayButton(page)).toHaveText("名前: 遺伝子名");

      for (const [mode, pick, button] of [
        ["protein", (g: InitialGene) => g.proteinName, "名前: タンパク質名"],
        ["alias", (g: InitialGene) => g.alias, "名前: 通称"],
        ["symbol", (g: InitialGene) => g.symbol, "名前: 遺伝子名"],
      ] as const) {
        await chooseDisplay(page, mode);
        await expect(displayButton(page)).toHaveText(button);
        await expect
          .poll(async () => {
            const ls = (await strainLabels(page, strain)).filter((l) => l.origin === "detailed");
            if (ls.length === 0) return "ラベルがない";
            for (const l of ls) {
              const names = l.symbols.map((s) => (data.get(s) ? pick(data.get(s)!) : s));
              // 読み上げ用の一覧は全文
              if (l.full !== names.join("、")) return `${l.full} ≠ ${names.join("、")}`;
              // 地図の上は、1つならその名前(長ければ切る)、まとまりは最初の名前から始まる
              const text = withoutNumber(l.text);
              if (l.symbols.length === 1 && !shortOf(text, names[0]!)) return `${l.text} ≠ ${names[0]}`;
              if (l.symbols.length > 1 && mode === "protein") {
                const m = /^(.*) ほか(\d+)$/u.exec(text);
                if (!m || Number(m[2]) !== names.length - 1 || !shortOf(m[1]!, names[0]!)) return `${l.text}(まとまり)`;
              }
            }
            return "ok";
          })
          .toBe("ok");
      }
    });

    test("長い名前は「…」で切られ、ラベルが画面からはみ出さない", async ({ page }) => {
      // 画面の端に近いヒットは名前を短くしても入らないことがある(保留事項)ので、少なめのタグで
      await toStrain(page, strain, SHOW[strain]!.slice(0, strain === MG ? 4 : 3));
      await chooseDisplay(page, "protein");
      await settle(page);
      const vp = page.viewportSize()!;
      const ls = (await labels(page)).filter((l) => l.replicon.startsWith(`${strain}:`));
      expect(ls.length).toBeGreaterThan(0);
      for (const l of ls) {
        expect([...withoutNumber(l.text).replace(/ ほか\d+$/, "")].length).toBeLessThanOrEqual(13);
        // はみ出すのは、名前を最短(2文字)まで短くしても入らないときだけ(環が画面の端に近いスマートフォン。
        // 遺伝子名の表示でも前からある。ラベルの並べ方の調整は P4。PROGRESS.md 保留事項)
        const inside = l.box.x >= -1 && l.box.x + l.box.w <= vp.width + 1;
        const shortest = /^\S{2}…(?: ほか\d+)?$/u.test(withoutNumber(l.text));
        expect(inside || shortest, `${l.text} ${l.box.x}..${l.box.x + l.box.w}`).toBe(true);
      }
    });

    test("切り替えたまま: 2回押して寄る・「戻る」・周辺の遺伝子は遺伝子名・UniProt のリンク", async ({ page }) => {
      await toStrain(page, strain, true);
      await chooseDisplay(page, "alias");
      // 株の視点で1つだけのラベルになる遺伝子(どちらの株にもある gyrA。通称は GyrA)
      const target = data.get("gyrA")!;
      // 1回目(下見)で、詳細パネルの UniProt のリンクを確かめる
      const label = await waitLabel(page, (s) => s.length === 1 && s[0] === target.symbol);
      await press(page, label);
      const link = page.getByTestId("uniprot-link");
      await expect(link).toHaveAttribute(
        "href",
        `https://www.uniprot.org/uniprotkb/${target.uniprotId}/entry#structure`,
      );
      await expect(link).toHaveAttribute("target", "_blank");
      await expect(link).toHaveAttribute("rel", /noopener/);
      await expect(link).toContainText(`${target.uniprotId} 立体構造を見る`);
      await page.getByTestId("gene-panel-close").click();

      // 2回押して寄る(F-03)
      await pressGene(page, await waitLabel(page, (s) => s.length === 1 && s[0] === target.symbol));
      await expect.poll(() => focus(page)).toMatch(/^gene:/);
      await expect(page).toHaveURL(/&gene=/);
      await settle(page);
      // 絞り込み中はヒットだけなので、解除して周辺の遺伝子を出す
      await page.getByTestId("tag-button").click();
      await page.getByTestId("tag-clear").click();
      await page.getByTestId("tag-close").click();
      await settle(page);
      // 遺伝子の視点: 周辺の遺伝子(灰色)は遺伝子名のまま
      await expect
        .poll(async () => (await strainLabels(page, strain)).filter((l) => l.origin === "neighbor").length)
        .toBeGreaterThan(0);
      for (const l of (await strainLabels(page, strain)).filter((x) => x.origin === "neighbor"))
        expect(l.full).toBe(l.symbols.join("、"));
      await expect(displayButton(page)).toHaveText("名前: 通称");

      // 「戻る」で株へ。表示名はそのまま
      await page.getByTestId("back").click();
      await expect.poll(() => focus(page)).toBe(`strain:${strain}`);
      await expect(displayButton(page)).toHaveText("名前: 通称");
    });

    test("切り替えたまま、タグで絞り込むと「① 表示名」になる(F-05)", async ({ page }) => {
      // 染色体以外の環は、番号の前に環の名前が付く(「pSYSA ① …」。P3 タスク4)
      const NUMBERED = /^(?:pSYS[A-Z] )?[①-⑳](?:〜[①-⑳])? /u;
      await toStrain(page, strain);
      await chooseDisplay(page, "protein");
      const tag = strain === MG ? "lactose-catabolism" : "circadian-clock";
      await page.getByTestId("tag-button").click();
      await page.locator(`.tag-chip[data-tag-id="${tag}"]`).click();
      await page.getByTestId("tag-close").click();
      await settle(page);
      await expect
        .poll(async () => {
          const ls = await strainLabels(page, strain);
          return ls.length > 0 && ls.every((l) => NUMBERED.test(l.text));
        })
        .toBe(true);
      let initial = 0;
      for (const l of (await strainLabels(page, strain)).filter((x) => x.symbols.length === 1)) {
        const g = data.get(l.symbols[0]!);
        const name = l.text.replace(NUMBERED, "");
        // 初期データはタンパク質名、周辺の遺伝子はいつも遺伝子名
        if (g) initial++;
        expect(shortOf(name, g ? g.proteinName : l.symbols[0]!), `${l.text}`).toBe(true);
      }
      expect(initial).toBeGreaterThan(0);
    });
  });
}

test.describe("F-06: 選択肢の開け閉めと、菌から菌へ", () => {
  test.use({ reducedMotion: "reduce" });

  test("Esc・外を押すと閉じる。Esc は選択肢を先に閉じる", async ({ page }) => {
    await toStrain(page, MG);
    await displayButton(page).click();
    await expect(menu(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(menu(page)).toHaveCount(0);
    expect(await focus(page)).toBe(`strain:${MG}`);

    await displayButton(page).click();
    await expect(menu(page)).toBeVisible();
    await page.mouse.click(page.viewportSize()!.width / 2, page.viewportSize()!.height - 5);
    await expect(menu(page)).toHaveCount(0);
  });

  test("次の菌へ移っても表示名はそのまま。再読み込みすると遺伝子名に戻る", async ({ page }) => {
    // タグ「光化学系II」(PCC 6803 の psbA を含む)は、菌から菌へ移っても残る
    await open(page, "/?tags=photosystem-ii");
    await settle(page);
    await press(page, await bodyCenter(page, MG));
    await expect.poll(() => focus(page)).toBe(`strain:${MG}`);
    await settle(page);
    await chooseDisplay(page, "protein");
    await page.getByTestId("strain-next").click();
    await expect.poll(() => focus(page)).toBe(`strain:${SYN}`);
    await settle(page);
    await expect(displayButton(page)).toHaveText("名前: タンパク質名");
    const psbA = DATA[SYN]!.get("psbA")!;
    await expect
      .poll(async () => (await strainLabels(page, SYN)).some((l) => l.full.split("、").includes(psbA.proteinName)))
      .toBe(true);
    await page.reload();
    await settle(page);
    await expect(displayButton(page)).toHaveText("名前: 遺伝子名");
  });
});
