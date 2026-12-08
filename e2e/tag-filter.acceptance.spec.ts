// 役割タグの絞り込み(F-05。PLAN.md P3 タスク1、SPEC.md 4章・5章、DESIGN.md 4.6.3〜4.6.5)。
// 受け入れ基準: 該当する遺伝子だけが残り、ゲノム上の並び順と、隣り合う遺伝子どうしの距離が分かる。
// あわせて、絞り込み中でも F-01〜F-04 と菌から菌へ(Q-14)が成り立つことを、2株で確かめる。
// パソコン、スマートフォン縦、スマートフォン横の3通りで流す(playwright.config.ts)。

import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import {
  bodyCenter,
  camera,
  focus,
  labels,
  markIds,
  MG,
  open,
  pixel,
  press,
  pressGene,
  settle,
  waitLabel,
} from "./helpers.js";

const SYN = "synechocystis-pcc6803";
const MG_CHR = `${MG}:chr`;

const tagButton = (page: Page) => page.getByTestId("tag-button");
const panel = (page: Page) => page.getByTestId("tag-panel");
/** タグの札(タグの ID で。P5-1b) */
const chip = (page: Page, id: string) => page.locator(`.tag-chip[data-tag-id="${id}"]`);
const notes = (page: Page, kind: string, replicon: string) =>
  page.locator(`[data-testid="gene-labels"] li[data-kind="${kind}"][data-replicon="${replicon}"]`);

/** タグの索引(public/tags。件数の正本) */
const INDEX = (strain: string) =>
  (JSON.parse(readFileSync(`public/tags/${strain}.json`, "utf8")) as { tags: Record<string, string[]> }).tags;

/** 一覧を開いて、株へ寄る */
async function toStrain(page: Page, strain: string) {
  await press(page, await bodyCenter(page, strain));
  await expect.poll(() => focus(page)).toBe(`strain:${strain}`);
  await settle(page);
}

/** タグを選んで、一覧を閉じる */
async function choose(page: Page, ...tags: string[]) {
  if (!(await panel(page).isVisible())) await tagButton(page).click();
  await expect(page.getByTestId("tag-loading")).toHaveCount(0);
  for (const t of tags) await chip(page, t).click();
  if (await panel(page).isVisible()) await page.getByTestId("tag-close").click();
  await expect(panel(page)).toHaveCount(0);
  await settle(page);
}

/** その環のラベルの文字 */
async function labelTexts(page: Page, replicon: string) {
  return (await labels(page)).filter((l) => l.replicon === replicon).map((l) => l.text);
}
/** その環のラベルの文字(置けなくて出さなかった名前も。小さい画面ではヒットが多いと一部を出さない。P5-1b) */
async function allLabelTexts(page: Page, replicon: string) {
  const hidden = await page
    .locator(`[data-testid="gene-labels"] li[data-kind="label-hidden"][data-replicon="${replicon}"]`)
    .evaluateAll((lis: HTMLElement[]) => lis.map((li) => li.dataset.text ?? ""));
  return [...(await labelTexts(page, replicon)), ...hidden];
}

/** 番号(①〜㊿・(51))で始まるラベル */
const NUMBERED = /^(?:\S+ )?[\u2460-\u2473\u3251-\u325f\u32b1-\u32bf(]/u;

test.describe("F-05: 役割タグで絞り込む(動きを減らす設定)", () => {
  test.use({ reducedMotion: "reduce" });

  test("一覧ではタグを出さない。株の視点では全遺伝子のタグが件数つきで、件数の多い順・未分類は最後に一言つきで並ぶ", async ({
    page,
  }) => {
    const { errors } = await open(page);
    await expect(tagButton(page)).toHaveCount(0);
    await toStrain(page, MG);
    await expect(tagButton(page)).toHaveText("タグ");
    await tagButton(page).click();
    await expect(panel(page)).toBeVisible();
    await expect(page.getByTestId("tag-loading")).toHaveCount(0);
    const ids = await page.locator(".tag-chip").evaluateAll((els) => els.map((e) => e.getAttribute("data-tag-id")));
    const index = INDEX(MG);
    // 索引のタグが全部あり、件数は索引と同じ
    expect([...ids].sort()).toEqual(Object.keys(index).sort());
    for (const id of ["lactose-catabolism", "transport", "unclassified"])
      await expect(chip(page, id).locator(".tag-chip-count")).toHaveText(String(index[id]!.length));
    // 未分類はいつも最後。ほかは件数の多い順
    expect(ids.at(-1)).toBe("unclassified");
    const nums = (await page.locator(".tag-chip .tag-chip-count").allTextContents()).slice(0, -1).map(Number);
    expect([...nums].sort((a, b) => b - a)).toEqual(nums);
    await expect(page.getByTestId("tag-unclassified-note")).toHaveText(
      "未分類: UniProt に、タグにできるキーワードや GO がない遺伝子(働きが分からないとは限りません)",
    );
    // 原点の印は、絞り込みに関係なくいつも出る
    await expect(notes(page, "origin", MG_CHR)).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test("MG1655「ラクトース分解」: ヒット3個だけが並び順の番号つき・青い目盛りで残り、そこへ寄る。注目点は変わらず、URL にタグが入る", async ({
    page,
  }) => {
    const { errors } = await open(page);
    await toStrain(page, MG);
    const before = await camera(page);
    await choose(page, "lactose-catabolism");
    await expect(tagButton(page)).toHaveText("タグ 1・ヒット 3");
    expect(await labelTexts(page, MG_CHR)).toEqual(["① lacY", "② lacZ", "③ lacI"]);
    expect((await camera(page)).k).toBeGreaterThan(before.k * 50);
    expect(await focus(page)).toBe(`strain:${MG}`);
    await expect(page).toHaveURL(new RegExp(`\\?strain=${MG}&tags=lactose-catabolism$`));
    // 目盛りは青(ヒット。P5-1b): 目盛りの帯の中(環から少し内側。lacZ は −鎖)の色
    const lacZ = (await labels(page)).find((l) => l.symbols[0] === "lacZ")!;
    const dx = lacZ.ringCenter.x - lacZ.tick.x;
    const dy = lacZ.ringCenter.y - lacZ.tick.y;
    const d = Math.hypot(dx, dy);
    const [r, , b] = await pixel(page, lacZ.tick.x + (dx / d) * 3, lacZ.tick.y + (dy / d) * 3);
    expect(b! - r!).toBeGreaterThan(80);

    // 解除すると元に戻る(株の視点へ。一覧が開いているので、一覧に隠れない範囲の株の視点)。URL からも消える
    await tagButton(page).click();
    await page.getByTestId("tag-clear").click();
    await page.getByTestId("tag-close").click();
    await settle(page);
    expect((await camera(page)).k).toBeLessThanOrEqual(before.k * 1.01);
    expect((await camera(page)).k).toBeGreaterThan(before.k * 0.4);
    expect(await markIds(page)).toEqual([]);
    await expect(tagButton(page)).toHaveText("タグ");
    await expect(page).toHaveURL(new RegExp(`\\?strain=${MG}$`));
    expect(errors).toEqual([]);
  });

  test("50個以下なら全部のヒットに並び順の番号。2つ選ぶと「または」", async ({ page }) => {
    await open(page);
    await toStrain(page, MG);
    await choose(page, "galactose-metabolism");
    await expect(tagButton(page)).toHaveText("タグ 1・ヒット 4");
    const texts = await labelTexts(page, MG_CHR);
    expect(texts.length).toBeGreaterThan(0);
    for (const t of texts) expect(t).toMatch(NUMBERED);
    await expect(notes(page, "distance", MG_CHR)).toHaveCount(0);

    await choose(page, "lactose-catabolism");
    await expect(tagButton(page)).toHaveText("タグ 2・ヒット 7");
    await tagButton(page).click();
    await expect(page.getByTestId("tag-hit-count")).toHaveText("ヒット 7 個");
    // URL は対応表の並び
    await expect(page).toHaveURL(/tags=galactose-metabolism,lactose-catabolism$/);
  });

  test("50個を超えると(「輸送」748個)、目盛りは全部出て、番号は付けず、名前は重ならない所だけ", async ({ page }) => {
    const { errors } = await open(page);
    await toStrain(page, MG);
    await choose(page, "transport");
    const n = INDEX(MG).transport!.length;
    expect(n).toBeGreaterThan(50);
    await expect(tagButton(page)).toHaveText(`タグ 1・ヒット ${n}`);
    // MG1655 の目盛り(隣の PCC 6803 の分は除く。周辺の遺伝子の id は ncbi:b…、初期データは init:<名前>)
    const mgMarks = async () => (await markIds(page)).filter((id) => /^(ncbi:b|init:[^:]+$)/.test(id)).length;
    await expect.poll(mgMarks).toBe(n);
    const ls = (await labels(page)).filter((l) => l.replicon === MG_CHR);
    expect(ls.length).toBeGreaterThan(0);
    for (const l of ls) expect(l.text).not.toMatch(NUMBERED);
    for (let i = 0; i < ls.length; i++)
      for (let j = i + 1; j < ls.length; j++) {
        const a = ls[i]!.box;
        const b = ls[j]!.box;
        const hit = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
        expect(hit, `${ls[i]!.text} と ${ls[j]!.text}`).toBe(false);
      }
    expect(errors).toEqual([]);
  });

  test("「未分類」も選べ、件数は索引と同じ", async ({ page }) => {
    await open(page);
    await toStrain(page, SYN);
    await choose(page, "unclassified");
    await expect(tagButton(page)).toHaveText(`タグ 1・ヒット ${INDEX(SYN).unclassified!.length}`);
  });

  test("初期データのない実際の株(B. subtilis 168、P5-2): タグで全遺伝子のヒットが出て、件数と目盛りの数が索引と同じ", async ({
    page,
  }) => {
    const BSU = "bsubtilis-168";
    const { errors } = await open(page, `/?strain=${BSU}&tags=dna-replication`);
    await settle(page);
    const ids = INDEX(BSU)["dna-replication"]!;
    expect(ids.length).toBeGreaterThan(0);
    await expect(tagButton(page)).toHaveText(`タグ 1・ヒット ${ids.length}`);
    const want = new Set(ids);
    await expect
      .poll(async () => (await markIds(page)).filter((id) => want.has(id.split(":").pop()!)).length)
      .toBe(ids.length);
    expect(errors).toEqual([]);
  });

  test("B. subtilis 168 の新しいタグ(Q-24): 一覧に「胞子形成・発芽」が件数つきで出て、選ぶとヒットが索引と同じ", async ({
    page,
  }) => {
    const BSU = "bsubtilis-168";
    const ids = INDEX(BSU).sporulation!;
    expect(ids.length).toBeGreaterThan(200);
    const { errors } = await open(page);
    await toStrain(page, BSU);
    await tagButton(page).click();
    await expect(page.getByTestId("tag-loading")).toHaveCount(0);
    await expect(chip(page, "sporulation")).toContainText("胞子形成・発芽");
    await expect(chip(page, "sporulation").locator(".tag-chip-count")).toHaveText(String(ids.length));
    for (const t of ["competence", "antimicrobial-synthesis"]) await expect(chip(page, t)).toHaveCount(1);
    await page.getByTestId("tag-close").click();
    await choose(page, "sporulation");
    await expect(tagButton(page)).toHaveText(`タグ 1・ヒット ${ids.length}`);
    expect(errors).toEqual([]);
  });

  test("黄色ブドウ球菌の新しいタグ(Q-31): 「病原性・毒素」が件数つきで出て、選ぶとヒットが索引と同じ。色素は新しい名前", async ({
    page,
  }) => {
    const SAU = "saureus-nctc8325";
    const ids = INDEX(SAU).virulence!;
    expect(ids.length).toBe(89);
    const { errors } = await open(page);
    await toStrain(page, SAU);
    await tagButton(page).click();
    await expect(page.getByTestId("tag-loading")).toHaveCount(0);
    await expect(chip(page, "virulence")).toContainText("病原性・毒素");
    await expect(chip(page, "virulence").locator(".tag-chip-count")).toHaveText(String(ids.length));
    await expect(chip(page, "light-harvesting")).toContainText("色素(光捕集など)");
    await page.getByTestId("tag-close").click();
    await choose(page, "virulence");
    await expect(tagButton(page)).toHaveText(`タグ 1・ヒット ${ids.length}`);
    const want = new Set(ids);
    await expect
      .poll(async () => (await markIds(page)).filter((id) => want.has(id.split(":").pop()!)).length)
      .toBe(ids.length);
    expect(errors).toEqual([]);
  });

  test("PCC 7942(P5-2): シアノバクテリアのタグ「概日時計」が件数つきで出て、選ぶとヒットが索引と同じ(kaiA・kaiB・kaiC を含む)", async ({
    page,
  }) => {
    const S7942 = "synechococcus-pcc7942";
    const ids = INDEX(S7942)["circadian-clock"]!;
    expect(ids.length).toBe(8);
    expect(ids).toEqual(expect.arrayContaining(["Synpcc7942_1216", "Synpcc7942_1217", "Synpcc7942_1218"]));
    const { errors } = await open(page);
    await toStrain(page, S7942);
    await tagButton(page).click();
    await expect(page.getByTestId("tag-loading")).toHaveCount(0);
    await expect(chip(page, "circadian-clock").locator(".tag-chip-count")).toHaveText(String(ids.length));
    await page.getByTestId("tag-close").click();
    await choose(page, "circadian-clock");
    await expect(tagButton(page)).toHaveText(`タグ 1・ヒット ${ids.length}`);
    const want = new Set(ids);
    await expect
      .poll(async () => (await markIds(page)).filter((id) => want.has(id.split(":").pop()!)).length)
      .toBe(ids.length);
    expect(errors).toEqual([]);
  });

  test("URL の tags で開くと、そのタグで絞り込んだ状態になる。知らない ID は無視して URL から外す", async ({
    page,
  }) => {
    const { errors } = await open(page, `/?strain=${MG}&tags=lactose-catabolism,no-such-tag`);
    await settle(page);
    await expect(tagButton(page)).toHaveText("タグ 1・ヒット 3");
    await expect.poll(async () => (await labelTexts(page, MG_CHR)).join(" ")).toBe("① lacY ② lacZ ③ lacI");
    await expect(page).toHaveURL(new RegExp(`\\?strain=${MG}&tags=lactose-catabolism$`));
    expect(errors).toEqual([]);
  });

  test("PCC 6803: 「概日時計」は染色体だけ、「DNA修復」は染色体とプラスミドにまたがるので株の視点", async ({
    page,
  }) => {
    const { errors } = await open(page);
    await toStrain(page, SYN);
    const strainView = await camera(page);
    await choose(page, "circadian-clock");
    await expect(tagButton(page)).toHaveText("タグ 1・ヒット 8");
    for (const t of await labelTexts(page, `${SYN}:chr`)) expect(t).toMatch(NUMBERED);

    await tagButton(page).click();
    await chip(page, "circadian-clock").click();
    await choose(page, "dna-repair");
    await expect(tagButton(page)).toHaveText(`タグ 1・ヒット ${INDEX(SYN)["dna-repair"]!.length}`);
    // 染色体以外の環は、番号の前に環の名前(P3 タスク4。どの環の①かが分かるように)
    const pSYSA = await allLabelTexts(page, `${SYN}:pSYSA`);
    expect(pSYSA.length).toBeGreaterThan(0);
    for (const t of pSYSA) expect(t).toMatch(/^pSYSA [①②]/);
    expect(Math.abs((await camera(page)).k / strainView.k - 1)).toBeLessThan(0.01);
    expect(errors).toEqual([]);
  });

  test("絞り込み中でも F-03(遺伝子を押すと詳細)・F-04(プラスミドなし)が成り立つ。注目している遺伝子はヒットでなくても残る", async ({
    page,
  }) => {
    await open(page);
    await toStrain(page, MG);
    await choose(page, "dna-topology");
    await expect(notes(page, "note", `${MG}:plasmid`)).toHaveText(["この株にはプラスミドなし"]);
    await pressGene(page, await waitLabel(page, (s) => s.length === 1 && s[0] === "gyrA"));
    await expect(page).toHaveURL(/gene=b2231&tags=dna-topology$/);
    await settle(page);
    await expect(page.getByTestId("gene-panel")).toContainText("gyrA");

    // 遺伝子の視点でタグを変えても、カメラは動かず、見ている遺伝子は残る(番号なし)
    const k = (await camera(page)).k;
    await tagButton(page).click();
    await chip(page, "dna-topology").click();
    await chip(page, "lactose-catabolism").click();
    await page.getByTestId("tag-close").click();
    await settle(page);
    expect((await camera(page)).k).toBe(k);
    expect(await labelTexts(page, MG_CHR)).toContain("gyrA");
    await expect(page.getByTestId("gene-panel")).toContainText("gyrA");
  });

  test("Esc は、まずタグの一覧を閉じる。もう一度で「戻る」", async ({ page }) => {
    await open(page);
    await toStrain(page, MG);
    await tagButton(page).click();
    await page.keyboard.press("Escape");
    await expect(panel(page)).toHaveCount(0);
    expect(await focus(page)).toBe(`strain:${MG}`);
    await page.keyboard.press("Escape");
    await expect.poll(() => focus(page)).toBe("list");
  });

  test("絞り込みは、菌から菌へ移っても「戻る」でも残る(URL にも残る)。ヒットのない株では「該当なし」", async ({
    page,
  }) => {
    await open(page);
    await toStrain(page, MG);
    await choose(page, "lactose-catabolism");
    await page.getByTestId("strain-next").click();
    await expect.poll(() => focus(page)).toBe(`strain:${SYN}`);
    await expect(page.getByRole("status")).toContainText("該当なし");
    await expect(tagButton(page)).toHaveText("タグ 1・ヒット 0");
    await expect(page).toHaveURL(new RegExp(`\\?strain=${SYN}&tags=lactose-catabolism$`));
    // 選んだタグは、移った先の一覧にも件数 0 で残り、外せる
    await tagButton(page).click();
    await expect(chip(page, "lactose-catabolism")).toContainText("0");
    await expect(chip(page, "lactose-catabolism")).toHaveAttribute("aria-pressed", "true");
    await page.getByTestId("tag-close").click();

    await page.getByTestId("strain-prev").click();
    await expect.poll(() => focus(page)).toBe(`strain:${MG}`);
    await settle(page);
    // 移った先は株の視点(SPEC.md 4章の Q-14 のまま)。3個は近いので「①〜③ lac ×3」にまとまる
    expect(await labelTexts(page, MG_CHR)).toEqual(["①〜③ lac ×3"]);
    await page.getByTestId("back").click();
    await expect.poll(() => focus(page)).toBe("list");
    await expect(page).toHaveURL(/\?tags=lactose-catabolism$/);
    await settle(page);
    await toStrain(page, MG);
    await expect(tagButton(page)).toHaveText("タグ 1・ヒット 3");
  });
});

/** DNA 分子の id → 長さ(data/strains.json) */
const LENGTH = new Map(
  (
    JSON.parse(readFileSync("data/strains.json", "utf8")).strains as {
      replicons: { id: string; length: number | null }[];
    }[]
  ).flatMap((st) => st.replicons.map((r) => [r.id, r.length ?? 0] as const)),
);

/** 株の環(画面上の中心と半径)。DNA 分子の id → 環 */
async function ringsOf(page: Page, strain: string) {
  const list = await page
    .locator(`li[data-strain="${strain}"]`)
    .evaluate((li: HTMLElement) => (li.dataset.rings ?? "").split(";").map((p) => p.split(",")));
  return new Map(list.map(([id, x, y, r]) => [id!, { cx: Number(x), cy: Number(y), r: Number(r) }]));
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * ヒット(番号つきのラベル)の名前の箱と目盛りの位置が、すべて画面の中にあり、タグの一覧と重ならないか。
 * 合わないものを文字で返す(空なら合格)
 */
async function hiddenHits(page: Page, strain: string): Promise<string[]> {
  const vp = page.viewportSize()!;
  const panelBox = (await panel(page).count()) ? await panel(page).boundingBox() : null;
  const p = panelBox ? { x: panelBox.x, y: panelBox.y, w: panelBox.width, h: panelBox.height } : null;
  const rings = await ringsOf(page, strain);
  const problems: string[] = [];
  const hits = (await labels(page)).filter((l) => l.replicon.startsWith(`${strain}:`) && /^[①-⑳]/.test(l.text));
  if (hits.length === 0) problems.push("ヒットのラベルがない");
  for (const l of hits) {
    const box = { x: l.box.x, y: l.box.y, w: l.box.w, h: l.box.h };
    const ring = rings.get(l.replicon)!;
    const len = LENGTH.get(l.replicon)!;
    const ticks = l.starts.map((start) => {
      const a = ((start - 1) / len) * 2 * Math.PI;
      return { x: ring.cx + ring.r * Math.sin(a), y: ring.cy - ring.r * Math.cos(a), w: 1, h: 1 };
    });
    for (const [what, b] of [["名前", box] as const, ...ticks.map((t) => ["目盛り", t] as const)]) {
      if (b.x < 0 || b.y < 0 || b.x + b.w > vp.width || b.y + b.h > vp.height)
        problems.push(`${l.text} の${what}が画面の外`);
      if (p && overlaps(b, p)) problems.push(`${l.text} の${what}がタグの一覧に隠れる`);
    }
  }
  return problems;
}

/** 画面の大きさはテストで決めるので、パソコンの設定だけで流す */
function desktopOnly() {
  test.skip(test.info().project.name !== "desktop", "大きさを指定するので、パソコンの設定だけで流す");
}

/** 小さい窓・スマートフォン縦横・縦に細長い窓(SPEC.md 5章 F-05「小さい窓でもヒットがタグの一覧に隠れない」) */
const SIZES = [
  { name: "パソコンの小さい窓", width: 800, height: 445 },
  { name: "スマートフォン縦", width: 412, height: 839 },
  { name: "スマートフォン横", width: 812, height: 375 },
  { name: "小さいスマートフォン横", width: 667, height: 375 },
  { name: "縦に細長い窓", width: 500, height: 900 },
];
const CASES = [
  { strain: MG, tag: "galactose-metabolism", name: "ガラクトース代謝" },
  { strain: MG, tag: "lactose-catabolism", name: "ラクトース分解" },
  { strain: SYN, tag: "circadian-clock", name: "概日時計" },
  { strain: SYN, tag: "metal-resistance", name: "金属耐性" },
];

for (const size of SIZES) {
  test.describe(`F-05: 小さい窓でもヒットがタグの一覧に隠れない(${size.name} ${size.width}×${size.height})`, () => {
    test.use({ reducedMotion: "reduce", viewport: { width: size.width, height: size.height } });
    test.beforeEach(desktopOnly);

    for (const c of CASES) {
      test(`${c.strain === MG ? "MG1655" : "PCC 6803"}「${c.name}」を、一覧を開いたまま選ぶ`, async ({ page }) => {
        const { errors } = await open(page, `/?strain=${c.strain}`);
        await settle(page);
        await tagButton(page).click();
        await expect(panel(page)).toBeVisible();
        await expect(page.getByTestId("tag-loading")).toHaveCount(0);
        // 一覧を開いただけでは、カメラは動かない
        const before = await camera(page);
        await settle(page);
        expect(await camera(page)).toEqual(before);
        await chip(page, c.tag).click();
        await settle(page);
        await expect(panel(page)).toBeVisible();
        expect(await hiddenHits(page, c.strain)).toEqual([]);
        expect(errors).toEqual([]);
      });
    }
  });
}

test.describe("F-05: とても小さい縦長の窓(360×400)では、タグを選ぶと一覧を閉じる", () => {
  test.use({ reducedMotion: "reduce", viewport: { width: 360, height: 400 } });
  test.beforeEach(desktopOnly);

  test("選ぶと一覧が閉じ、ヒットが画面の中に収まる", async ({ page }) => {
    await open(page, `/?strain=${MG}`);
    await settle(page);
    await tagButton(page).click();
    await chip(page, "lactose-catabolism").click();
    await expect(panel(page)).toHaveCount(0);
    await settle(page);
    await expect(tagButton(page)).toHaveText("タグ 1・ヒット 3");
    expect(await hiddenHits(page, MG)).toEqual([]);
  });
});

/** 案C(SPEC.md 4章、Q-19): 一覧の幅は画面の幅の 22%、ただし最大 280px */
for (const [width, height] of [
  [1920, 1080],
  [1366, 768],
  [1200, 800],
  [800, 445],
  [812, 375],
] as const) {
  test.describe(`Q-19: 一覧の比が一定で、最大 280px(${width}×${height})`, () => {
    test.use({ reducedMotion: "reduce", viewport: { width, height } });
    test.beforeEach(desktopOnly);

    test("一覧の幅は min(画面の幅の 22%, 280px)", async ({ page }) => {
      await open(page, `/?strain=${MG}`);
      await settle(page);
      await tagButton(page).click();
      const box = (await panel(page).boundingBox())!;
      expect(box.width).toBeCloseTo(Math.min(width * 0.22, 280), 0);
    });
  });
}

/**
 * スマートフォン縦(390×844)で、ヒットが多めのとき(DNA複製 43個)と、上限(22個)以下で重ねて出すとき
 * (防御・制限修飾 21個)の名前(P5-1b の確認でユーザーが依頼。SPEC.md 4章「地図の上のラベル」)。
 * 名前は画面の外・ボタンなどの部品・「この株にはプラスミドなし」の文字に重ならない。出せない名前は読み上げ用の一覧に残る
 */
test.describe("P5-1b: スマートフォン縦で、ヒットの名前が画面の外・部品・注記の文字に重ならない", () => {
  test.use({ reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
  test.beforeEach(() => {
    test.skip(test.info().project.name !== "mobile", "スマートフォン縦の設定だけで流す");
  });

  const PARTS = [
    "emphasis-toggle",
    "back",
    "search-button",
    "tag-button",
    "display-button",
    "strain-prev",
    "strain-next",
    "scale-bar-vertical",
    "scale-bar-horizontal",
    "build-info",
    "gene-hint-narrow",
    "tag-panel",
  ];
  /** 線分 p→q が箱を横切るか(箱は 1px 縮める。src/map/labels.ts の segmentHitsBox と同じ考え) */
  function crosses(p: { x: number; y: number }, q: { x: number; y: number }, b: Box): boolean {
    const [x0, x1, y0, y1] = [b.x + 1, b.x + b.w - 1, b.y + 1, b.y + b.h - 1];
    let [t0, t1] = [0, 1];
    for (const [pk, qk] of [
      [p.x - q.x, p.x - x0],
      [q.x - p.x, x1 - p.x],
      [p.y - q.y, p.y - y0],
      [q.y - p.y, y1 - p.y],
    ]) {
      if (pk === 0) {
        if (qk! < 0) return false;
        continue;
      }
      const r = qk! / pk!;
      if (pk! < 0) t0 = Math.max(t0, r);
      else t1 = Math.min(t1, r);
      if (t0 > t1) return false;
    }
    return true;
  }

  async function problems(page: Page, strain: string = MG): Promise<string[]> {
    const vp = page.viewportSize()!;
    const boxes: { id: string; x: number; y: number; w: number; h: number }[] = [];
    for (const id of PARTS) {
      const loc = page.getByTestId(id);
      if ((await loc.count()) === 0 || !(await loc.isVisible())) continue;
      const b = (await loc.boundingBox())!;
      boxes.push({ id, x: b.x, y: b.y, w: b.width, h: b.height });
    }
    // 「この株にはプラスミドなし」(2行。data-pos は1行目の文字の中ほど)の文字の範囲。プラスミドのある株(PCC 7942 など)にはない
    const noteLoc = notes(page, "note", `${strain}:plasmid`);
    let note: { id: string; x: number; y: number; w: number; h: number } | null = null;
    if ((await noteLoc.count()) > 0) {
      const [nx, ny] = ((await noteLoc.getAttribute("data-pos")) ?? "").split(",").map(Number);
      note = { id: "プラスミドなし", x: nx! - 45, y: ny! - 12, w: 90, h: 36 };
      boxes.push(note);
    }
    const out: string[] = [];
    for (const l of await labels(page)) {
      const b = { x: l.box.x, y: l.box.y, w: l.box.w, h: l.box.h };
      if (b.x < 0 || b.y < 0 || b.x + b.w > vp.width || b.y + b.h > vp.height) out.push(`${l.text} が画面の外`);
      for (const p of boxes) if (overlaps(b, p)) out.push(`${l.text} が ${p.id} に重なる`);
      // 引き出し線(目盛りから、名前の箱の目盛りに近い側の縁の真ん中へ。2026-12-08)も注記の文字を横切らない
      const anchor = { x: l.tick.x <= b.x + b.w / 2 ? b.x : b.x + b.w, y: b.y + b.h / 2 };
      if (note && crosses(l.tick, anchor, note)) out.push(`${l.text} の線が ${note.id} を横切る`);
    }
    return out;
  }

  test("黄色ブドウ球菌の「病原性・毒素」: 引き出し線が「この株にはプラスミドなし」を横切らない(2026-12-08)", async ({
    page,
  }) => {
    const SAU = "saureus-nctc8325";
    const { errors } = await open(page, `/?strain=${SAU}&tags=virulence`);
    await expect.poll(async () => (await labels(page)).length).toBeGreaterThan(0);
    await settle(page);
    expect(await problems(page, SAU)).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("PCC 7942 の「光合成」144件: 名前が画面の外・部品に重ならない(プラスミドがあるので注記はない。P5-2)", async ({
    page,
  }) => {
    const S7942 = "synechococcus-pcc7942";
    const { errors } = await open(page, `/?strain=${S7942}&tags=photosynthesis`);
    await expect.poll(async () => (await labels(page)).length).toBeGreaterThan(0);
    await settle(page);
    expect(await problems(page, S7942)).toEqual([]);
    expect(errors).toEqual([]);
  });

  for (const [tag, n, numbered] of [
    ["dna-replication", 43, true],
    ["defense-restriction-modification", 21, true],
  ] as const) {
    test(`${tag}(${n}個): 株の視点でも、タグの一覧を開いたままでも重ならない`, async ({ page }) => {
      const { errors } = await open(page, `/?strain=${MG}&tags=${tag}`);
      await expect.poll(async () => (await labels(page)).length).toBeGreaterThan(0);
      await settle(page);
      expect(INDEX(MG)[tag]).toHaveLength(n);
      expect(await problems(page)).toEqual([]);
      const ls = await labels(page);
      if (numbered) expect(ls.every((l) => NUMBERED.test(l.text))).toBe(true);
      // 置いた名前と、出せなかった名前(読み上げ用の一覧)で、ヒットの遺伝子名がそろう
      const symbols = new Set([
        ...ls.flatMap((l) => l.symbols),
        ...(await page
          .locator('[data-testid="gene-labels"] li[data-kind="label-hidden"]')
          .evaluateAll((lis: HTMLElement[]) => lis.flatMap((li) => (li.dataset.symbols ?? "").split(",")))),
      ]);
      expect(symbols.size).toBeGreaterThanOrEqual(n - 2);
      // タグの一覧(下のシート)を開いても
      await tagButton(page).click();
      await expect(panel(page)).toBeVisible();
      await settle(page);
      expect(await problems(page)).toEqual([]);
      expect(errors).toEqual([]);
    });
  }
});
