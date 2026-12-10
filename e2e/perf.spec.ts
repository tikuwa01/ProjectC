// 性能の測定(PLAN.md P2 T7、SPEC.md 6章、docs/PERFORMANCE.md)。`npm run perf` で流す(いつもの画面のテストには入れない)。
// - 最初の表示: 回線と CPU を遅くして、最初に地図を描くまでの時間(アプリの印 projectc:first-draw)
// - パン・ズームのなめらかさ: 毎コマ動かしながら、コマの間隔と1回の描画の時間(projectc:draw)
// 結果は表にして出力する。目安(パソコンの値)を満たさなければ失敗にする。スマートフォン相当の値は記録だけ。

import { readFileSync } from "node:fs";
import { type Browser, devices, expect, type Page, test } from "@playwright/test";

const MG = "ecoli-k12-mg1655";
const SHAPES = "http://localhost:4175/shapes.html";
const MANY = "http://localhost:4175/many-genes.html?strain=test-fictional-plasmid-strain";

/** 回線の条件(Chrome の開発者ツールの値に近いもの) */
const NETWORK = {
  "4G": { latency: 150, downloadThroughput: (9e6 / 8) | 0, uploadThroughput: (1.5e6 / 8) | 0 },
  遅い3G: { latency: 562, downloadThroughput: (1.6e6 / 8) | 0, uploadThroughput: (0.75e6 / 8) | 0 },
} as const;

const DEVICES = {
  パソコン: devices["Desktop Chrome"],
  スマートフォン: devices["Pixel 7"],
} as const;

const rows: string[][] = [];

/** MG1655 の遺伝子から、環の全体に散らばる n 個(タグの索引の locus tag を並べて等間隔に取る) */
function favoriteLoci(n: number): string[] {
  const tags = (JSON.parse(readFileSync(`public/tags/${MG}.json`, "utf8")) as { tags: Record<string, string[]> }).tags;
  const loci = [...new Set(Object.values(tags).flat())].filter((l) => /^b\d{4}$/.test(l)).sort();
  return Array.from({ length: n }, (_, i) => loci[Math.floor((i * loci.length) / n)]!);
}

async function newPage(
  browser: Browser,
  device: keyof typeof DEVICES,
  opts: { network?: keyof typeof NETWORK; cpu?: number },
) {
  const context = await browser.newContext({ ...DEVICES[device] });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  if (opts.network) {
    await cdp.send("Network.enable");
    await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
    await cdp.send("Network.emulateNetworkConditions", { offline: false, ...NETWORK[opts.network] });
  }
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: opts.cpu ?? 1 });
  return { page, close: () => context.close() };
}

const pct = (xs: number[], p: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * p))] ?? NaN;
};
const ms = (x: number) => x.toFixed(1);

test.describe.configure({ mode: "serial" });

test.afterAll(() => {
  const head = ["項目", "条件", "値", "目安"];
  const line = (r: string[]) => `| ${r.join(" | ")} |`;
  console.log(["", line(head), line(head.map(() => "---")), ...rows.map(line), ""].join("\n"));
});

for (const [device, network, cpu, limit] of [
  ["パソコン", "4G", 1, 3000],
  ["スマートフォン", "4G", 4, 3000],
  ["スマートフォン", "遅い3G", 4, null],
] as const) {
  test(`最初の表示: ${device}、${network}、CPU 1/${cpu}`, async ({ browser }) => {
    const { page, close } = await newPage(browser, device, { network, cpu });
    await page.goto("/");
    await page.waitForFunction(() => performance.getEntriesByName("projectc:first-draw").length > 0, null, {
      timeout: 60_000,
    });
    const t = await page.evaluate(() => performance.getEntriesByName("projectc:first-draw")[0]!.startTime);
    rows.push([
      "最初の表示",
      `${device}、${network}、CPU 1/${cpu}`,
      `${(t / 1000).toFixed(2)} 秒`,
      limit ? `${limit / 1000} 秒以内` : "参考",
    ]);
    await close();
    if (limit) expect(t).toBeLessThan(limit);
  });
}

/**
 * 毎コマ動かす(前半はホイールで拡大・縮小を行き来、後半はドラッグ)。コマの間隔と描画の時間を返す。
 * 入力はページの中で作る(1コマごとに Playwright から送ると、送る時間が混ざるため)。
 */
async function moveEveryFrame(page: Page, frames = 240) {
  await page.evaluate(() => performance.clearMeasures("projectc:draw"));
  const intervals = await page.evaluate(async (n) => {
    const c = document.querySelector("canvas")!;
    const r = c.getBoundingClientRect();
    const cx = r.width / 2;
    const cy = r.height / 2;
    const ts: number[] = [];
    await new Promise<void>((done) => {
      let i = 0;
      const half = n / 2;
      const step = (t: number) => {
        ts.push(t);
        if (i < half) {
          // 30コマごとに拡大と縮小を入れ替える(ズームの範囲の端に張り付かないように)
          const dir = Math.floor(i / 30) % 2 === 0 ? -1 : 1;
          c.dispatchEvent(
            new WheelEvent("wheel", { deltaY: 8 * dir, clientX: cx, clientY: cy, bubbles: true, cancelable: true }),
          );
        } else {
          const j = i - half;
          const x = cx + 120 * Math.sin(j / 15);
          if (j === 0)
            c.dispatchEvent(
              new MouseEvent("mousedown", { clientX: cx, clientY: cy, button: 0, bubbles: true, view: window }),
            );
          window.dispatchEvent(
            new MouseEvent("mousemove", { clientX: x, clientY: cy, buttons: 1, bubbles: true, view: window }),
          );
          if (j === half - 1)
            window.dispatchEvent(
              new MouseEvent("mouseup", { clientX: x, clientY: cy, button: 0, bubbles: true, view: window }),
            );
        }
        if (++i < n) requestAnimationFrame(step);
        else done();
      };
      requestAnimationFrame(step);
    });
    return ts.slice(1).map((t, k) => t - ts[k]!);
  }, frames);
  const draws = await page.evaluate(() => performance.getEntriesByName("projectc:draw").map((e) => e.duration));
  return { intervals, draws };
}

const SCENES = [
  { name: "一覧(L0)", url: "/" },
  { name: "株の視点(L1、絞り込みなし。環と原点の印だけ)", url: `/?strain=${MG}` },
  // P5-1b: タグは全遺伝子の入口。少ない(番号つき・名前は重なっても出す)、多い(番号なし)、いちばん多い(未分類)
  { name: "株の視点(L1、MG1655、タグ「DNA複製」43件)", url: `/?strain=${MG}&tags=dna-replication` },
  { name: "株の視点(L1、MG1655、タグ「輸送」778件)", url: `/?strain=${MG}&tags=transport` },
  // 予定①: タグ2つを「全部(AND)」で組み合わせる(OR なら 113件、AND で 10件)
  {
    name: "株の視点(L1、MG1655、タグ「DNA複製」「DNA修復」を全部(AND)で 10件)",
    url: `/?strain=${MG}&tags=dna-replication,dna-repair&tagmode=and`,
  },
  { name: "株の視点(L1、PCC 6803、タグ「未分類」2,106件)", url: "/?strain=synechocystis-pcc6803&tags=unclassified" },
  // P5-2(2026-12-08): 実際の株の1株目。未分類がいちばん多い株の1つ
  { name: "株の視点(L1、B. subtilis 168、タグ「未分類」1,625件)", url: "/?strain=bsubtilis-168&tags=unclassified" },
  { name: "株の視点(L1、B. subtilis 168、タグ「輸送」561件)", url: "/?strain=bsubtilis-168&tags=transport" },
  // P5-2(2026-12-08): 4株目。球菌の体、名前の多くが UniProt から
  {
    name: "株の視点(L1、S. aureus NCTC 8325、タグ「未分類」1,187件)",
    url: "/?strain=saureus-nctc8325&tags=unclassified",
  },
  {
    name: "株の視点(L1、S. aureus NCTC 8325、タグ「病原性・毒素」89件)",
    url: "/?strain=saureus-nctc8325&tags=virulence",
  },
  // P5-2(2026-12-08): 5株目。桿菌の体、プラスミド pANL、シアノバクテリアのタグ
  {
    name: "株の視点(L1、S. elongatus PCC 7942、タグ「未分類」1,212件)",
    url: "/?strain=synechococcus-pcc7942&tags=unclassified",
  },
  {
    name: "株の視点(L1、S. elongatus PCC 7942、タグ「光合成」144件)",
    url: "/?strain=synechococcus-pcc7942&tags=photosynthesis",
  },
  { name: "遺伝子の視点(L2、周辺の遺伝子あり)", url: `/?strain=${MG}&gene=b0344` },
  { name: "株の視点(L1、PCC 6803、プラスミド4本)", url: "/?strain=synechocystis-pcc6803" },
  {
    name: "株の視点(L1、PCC 6803、タグ「光合成」を一覧から選ぶ)",
    url: "/?strain=synechocystis-pcc6803",
    tags: ["光合成"],
  },
  {
    name: "株の視点(L1、MG1655、タグ「DNA複製」、表示名はタンパク質名)",
    url: `/?strain=${MG}&tags=dna-replication`,
    display: "protein",
  },
  { name: "株の視点(L1、MG1655、探す文字 dna で絞り込み中)", url: `/?strain=${MG}`, search: "dna" },
  // P5-2: yd は枯草菌にも多く(3株で約290件)上限 200 を超えるため yg に(3株で約120件、ほとんど MG1655)
  { name: "株の視点(L1、MG1655、探す文字 yg で絞り込み中・約120件)", url: `/?strain=${MG}`, search: "yg" },
  {
    name: "株の視点(L1、MG1655、探す文字 b を「それでも表示」・約2,400件)",
    url: `/?strain=${MG}`,
    search: "b",
    force: true,
  },
  { name: "株の視点(L1、遺伝子 1,000件、テスト専用ページ)", url: MANY },
  // P5-1: 株を増やしたときの一覧(架空の10株、2行に折り返し)
  { name: "細菌一覧(L0、架空の10株、テスト専用ページ)", url: "http://localhost:4175/many-strains.html" },
  // 強調モードは、絞り込みがないと対象なし(P5-1b)なので、タグで絞って測る
  {
    name: "株の視点(L1、MG1655、遺伝子強調モード、タグ「DNA複製」)",
    url: `/?strain=${MG}&tags=dna-replication`,
    emphasis: true,
  },
  {
    name: "株の視点(L1、PCC 6803、遺伝子強調モード、タグ「光合成」)",
    url: "/?strain=synechocystis-pcc6803&tags=photosynthesis",
    emphasis: true,
  },
  { name: "遺伝子の視点(L2、遺伝子強調モード、周辺の遺伝子あり)", url: `/?strain=${MG}&gene=b0344`, emphasis: true },
  // 体の形の型 段階 (2): 架空の弧菌・らせん菌(テスト専用ページ harness/shapes)
  { name: "細菌一覧(L0、架空の弧菌・らせん菌を含む7株、テスト専用ページ)", url: SHAPES },
  {
    name: "株の視点(L1、架空の弧菌、40 ヒット、テスト専用ページ)",
    url: SHAPES,
    open: "test-fictional-shape-v1",
    search: "v1g",
  },
  {
    name: "株の視点(L1、架空のらせん菌、40 ヒット、テスト専用ページ)",
    url: SHAPES,
    open: "test-fictional-shape-s1",
    search: "s1g",
  },
  // お気に入り 20 件(F-11。予定④): 一覧の星・バッジと、株の視点の星と名前
  { name: "細菌一覧(L0、お気に入り 20 件の星とバッジ)", url: "/", favorites: 20 },
  { name: "株の視点(L1、MG1655、お気に入り 20 件の星と名前)", url: `/?strain=${MG}`, favorites: 20 },
] as {
  open?: string;
  name: string;
  /** その数のお気に入り(MG1655 の遺伝子を環に散らして)を入れてから開く */
  favorites?: number;
  url: string;
  tags?: string[];
  display?: string;
  search?: string;
  force?: boolean;
  emphasis?: boolean;
}[];
// 「それでも表示する」(数千件)は押した人だけの動きなので、目安で失敗にせず記録だけにする(SPEC.md 4章 F-08)

for (const [device, cpu, strict] of [
  ["パソコン", 1, true],
  ["スマートフォン", 4, false],
] as const) {
  for (const scene of SCENES) {
    test(`なめらかさ: ${scene.name}、${device}、CPU 1/${cpu}`, async ({ browser }) => {
      const { page, close } = await newPage(browser, device, { cpu });
      await page.emulateMedia({ reducedMotion: "reduce" });
      if (scene.favorites) {
        const T = "2026-12-09T01:00:00.000Z";
        const items = favoriteLoci(scene.favorites).map((locusTag) => ({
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
      }
      await page.goto(scene.url);
      await expect(page.getByTestId("map")).toHaveAttribute("data-camera", /,/);
      await expect(page.getByTestId("map")).not.toHaveAttribute("data-animating", /.*/);
      if (scene.open) {
        // テスト専用ページには URL の株の指定がないので、体の環(data-track の最初の点)か体の真ん中を押して寄る
        const li = page.locator(`li[data-strain="${scene.open}"]`);
        const t = (await li.getAttribute("data-track")) ?? "";
        let p: { x: number; y: number };
        if (t) {
          const [x, y] = t.split(";")[0]!.split(",").map(Number);
          p = { x: x!, y: y! };
        } else {
          const [x, y, w, h] = ((await li.getAttribute("data-body")) ?? "").split(",").map(Number);
          p = { x: x! + w! / 2, y: y! + h! / 2 };
        }
        if (device === "スマートフォン") await page.touchscreen.tap(p.x, p.y);
        else await page.mouse.click(p.x, p.y);
        await expect(page.getByTestId("map")).toHaveAttribute("data-focus", `strain:${scene.open}`);
        await expect(page.getByTestId("map")).not.toHaveAttribute("data-animating", /.*/, { timeout: 5000 });
      }
      if (scene.favorites) {
        // お気に入りの位置(周辺の遺伝子のファイル)を読み終えて、星が全部出るまで待つ
        await expect
          .poll(() => page.locator('[data-testid="gene-labels"] li[data-kind="favorite"]').count())
          .toBe(scene.favorites);
      }
      if (scene.url.includes("gene=")) {
        // 周辺の遺伝子を読み終えて、灰色の名前が出るまで待つ
        await expect
          .poll(() => page.locator('[data-testid="gene-labels"] li[data-origin="neighbor"]').count())
          .toBeGreaterThan(0);
      }
      if (scene.url.includes("tags=")) {
        // URL のタグ: 索引と周辺の遺伝子を読み終えて、ヒットの目盛りが出て寄り終えるまで待つ
        await expect
          .poll(async () => ((await page.getByTestId("map").getAttribute("data-marks")) ?? "").length, {
            timeout: 15000,
          })
          .toBeGreaterThan(0);
        await expect(page.getByTestId("map")).not.toHaveAttribute("data-animating", /.*/, { timeout: 5000 });
      }
      if (scene.emphasis) {
        // 遺伝子強調モード(F-10)
        await page.getByTestId("mode-emphasis").click();
        await expect(page.getByTestId("map")).toHaveAttribute("data-emphasis", "on");
      }
      if (scene.tags) {
        // 役割タグの絞り込み(F-05)
        await page.getByTestId("tag-button").click();
        for (const t of scene.tags) await page.locator(`.tag-chip[data-tag="${t}"]`).click();
        await page.getByTestId("tag-close").click();
        await expect(page.getByTestId("map")).not.toHaveAttribute("data-animating", /.*/);
      }
      if (scene.display) {
        // 表示名の切り替え(F-06)
        await page.getByTestId("display-button").click();
        await page.locator(`.display-option[data-mode="${scene.display}"]`).click();
      }
      if (scene.search) {
        // 探す文字の絞り込み(F-08): 窓を閉じても残る。周辺の遺伝子を読み終えるまで待つ
        await page.getByTestId("search-button").click();
        await page.getByTestId("search-input").fill(scene.search);
        // 多すぎるときは、周辺の遺伝子を読み終えて知らせが出るまで待つ
        if (scene.force) await expect(page.getByTestId("search-too-many-status")).toBeVisible({ timeout: 15000 });
        else await expect(page.getByTestId("search-status")).not.toContainText("読み込み中", { timeout: 15000 });
        // 窓を閉じても、絞り込みは残る
        await page.keyboard.press("Escape");
        if (scene.force) await page.getByTestId("search-force-map").click();
        await expect(page.getByTestId("map")).not.toHaveAttribute("data-animating", /.*/, { timeout: 5000 });
      }
      const labelCount = await page.locator('[data-testid="gene-labels"] li[data-kind="label"]').count();
      const { intervals, draws } = await moveEveryFrame(page);
      await close();
      const interval95 = pct(intervals, 0.95);
      const draw95 = pct(draws, 0.95);
      rows.push([
        `なめらかさ: ${scene.name}`,
        `${device}、CPU 1/${cpu}(ラベル ${labelCount})`,
        `コマの間隔 p95 ${ms(interval95)} ms(最大 ${ms(Math.max(...intervals))})、描画 p50 ${ms(pct(draws, 0.5))} / p95 ${ms(draw95)} ms(${draws.length} 回)`,
        strict && !scene.force ? "間隔 p95 ≤ 17.5 ms、描画 p95 ≤ 8 ms" : "参考(描画 16 ms 以下)",
      ]);
      expect(draws.length).toBeGreaterThan(100);
      if (strict && !scene.force) {
        expect(interval95).toBeLessThanOrEqual(17.5);
        expect(draw95).toBeLessThanOrEqual(8);
      }
    });
  }
}

/** 菌から菌へ移るアニメーション(Q-14)の間の、コマの間隔と描画の時間 */
for (const [device, cpu, strict] of [
  ["パソコン", 1, true],
  ["スマートフォン", 4, false],
] as const) {
  test(`なめらかさ: 次の菌へ移るアニメーション(MG1655 → PCC 6803)、${device}、CPU 1/${cpu}`, async ({ browser }) => {
    const { page, close } = await newPage(browser, device, { cpu });
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto(`/?strain=${MG}`);
    const map = page.getByTestId("map");
    await expect(map).toHaveAttribute("data-camera", /,/);
    await expect(map).not.toHaveAttribute("data-animating", /.*/, { timeout: 5000 });
    await page.evaluate(() => performance.clearMeasures("projectc:draw"));
    // コマの記録は、押す前からページの中で始め、アニメーションが終わるまで続ける
    const recording = page.evaluate(
      () =>
        new Promise<number[]>((done) => {
          const c = document.querySelector("canvas")!;
          const ts: number[] = [];
          let started = false;
          const step = (t: number) => {
            if (c.dataset.animating) started = true;
            if (started) ts.push(t);
            if (started && !c.dataset.animating) done(ts.slice(1).map((x, k) => x - ts[k]!));
            else requestAnimationFrame(step);
          };
          requestAnimationFrame(step);
        }),
    );
    await page.getByTestId("strain-next").click();
    const intervals = await recording;
    const draws = await page.evaluate(() => performance.getEntriesByName("projectc:draw").map((e) => e.duration));
    await close();
    const interval95 = pct(intervals, 0.95);
    const draw95 = pct(draws, 0.95);
    rows.push([
      "なめらかさ: 次の菌へ移るアニメーション",
      `${device}、CPU 1/${cpu}`,
      `コマの間隔 p95 ${ms(interval95)} ms(最大 ${ms(Math.max(...intervals))})、描画 p50 ${ms(pct(draws, 0.5))} / p95 ${ms(draw95)} ms(${draws.length} 回)`,
      strict ? "間隔 p95 ≤ 17.5 ms、描画 p95 ≤ 8 ms" : "参考(描画 16 ms 以下)",
    ]);
    expect(intervals.length).toBeGreaterThan(20);
    if (strict) {
      expect(interval95).toBeLessThanOrEqual(17.5);
      expect(draw95).toBeLessThanOrEqual(8);
    }
  });
}

/** 遺伝子強調モード(F-10)の切り替えのアニメーション(約 0.6秒)の間の、コマの間隔と描画の時間 */
for (const [device, cpu, strict] of [
  ["パソコン", 1, true],
  ["スマートフォン", 4, false],
] as const) {
  test(`なめらかさ: 遺伝子強調モードへ切り替えるアニメーション(MG1655)、${device}、CPU 1/${cpu}`, async ({
    browser,
  }) => {
    const { page, close } = await newPage(browser, device, { cpu });
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto(`/?strain=${MG}`);
    const map = page.getByTestId("map");
    await expect(map).toHaveAttribute("data-camera", /,/);
    await expect(map).not.toHaveAttribute("data-animating", /.*/, { timeout: 5000 });
    await page.evaluate(() => performance.clearMeasures("projectc:draw"));
    const recording = page.evaluate(
      () =>
        new Promise<number[]>((done) => {
          const c = document.querySelector("canvas")!;
          const ts: number[] = [];
          let started = false;
          const step = (t: number) => {
            if (c.dataset.emphasisAnimating) started = true;
            if (started) ts.push(t);
            if (started && !c.dataset.emphasisAnimating) done(ts.slice(1).map((x, k) => x - ts[k]!));
            else requestAnimationFrame(step);
          };
          requestAnimationFrame(step);
        }),
    );
    await page.getByTestId("mode-emphasis").click();
    const intervals = await recording;
    const draws = await page.evaluate(() => performance.getEntriesByName("projectc:draw").map((e) => e.duration));
    await close();
    const interval95 = pct(intervals, 0.95);
    const draw95 = pct(draws, 0.95);
    rows.push([
      "なめらかさ: 遺伝子強調モードへ切り替えるアニメーション",
      `${device}、CPU 1/${cpu}`,
      `コマの間隔 p95 ${ms(interval95)} ms(最大 ${ms(Math.max(...intervals))})、描画 p50 ${ms(pct(draws, 0.5))} / p95 ${ms(draw95)} ms(${draws.length} 回)`,
      strict ? "間隔 p95 ≤ 17.5 ms、描画 p95 ≤ 8 ms" : "参考(描画 16 ms 以下)",
    ]);
    expect(intervals.length).toBeGreaterThan(10);
    if (strict) {
      expect(interval95).toBeLessThanOrEqual(17.5);
      expect(draw95).toBeLessThanOrEqual(8);
    }
  });
}

/** 名前で探す(F-08): 周辺の遺伝子(約 8,400件)を読み終えたあと、1文字ずつ打ったときの1回の時間 */
for (const [device, cpu, strict] of [
  ["パソコン", 1, true],
  ["スマートフォン", 4, false],
] as const) {
  test(`探す: 候補を出す時間、${device}、CPU 1/${cpu}`, async ({ browser }) => {
    const { page, close } = await newPage(browser, device, { cpu });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await expect(page.getByTestId("map")).toHaveAttribute("data-camera", /,/);
    await page.getByTestId("search-button").click();
    // 周辺の遺伝子を読み終えるまで待つ(読み込み中の文字が消える)
    await page.getByTestId("search-input").fill("dnaA");
    await expect(page.getByTestId("search-status")).not.toContainText("読み込み中", { timeout: 15000 });
    await page.evaluate(() => performance.clearMeasures("projectc:search"));
    const queries = [
      "d",
      "dn",
      "dna",
      "dnaa",
      "r",
      "re",
      "rec",
      "reca",
      "s",
      "sl",
      "sll",
      "sll0",
      "ガ",
      "ガラ",
      "b0",
      "b00",
    ];
    for (const q of queries) {
      await page.getByTestId("search-input").fill(q);
      // 候補の件数か、多すぎるときの知らせ(SPEC.md 4章 F-08)が出るまで
      await expect(page.locator('[data-testid="search-status"], [data-testid="search-too-many-status"]')).toBeVisible();
    }
    const times = await page.evaluate(() => performance.getEntriesByName("projectc:search").map((e) => e.duration));
    await close();
    const p95 = pct(times, 0.95);
    rows.push([
      "探す: 候補を出す時間",
      `${device}、CPU 1/${cpu}(${queries.length} 通りの入力)`,
      `p50 ${ms(pct(times, 0.5))} / p95 ${ms(p95)} ms(最大 ${ms(Math.max(...times))})`,
      strict ? "p95 ≤ 16 ms" : "参考",
    ]);
    expect(times.length).toBeGreaterThanOrEqual(queries.length);
    if (strict) expect(p95).toBeLessThanOrEqual(16);
  });
}

/** 一覧から探して遺伝子へ寄るアニメーション(F-08)の間の、コマの間隔と描画の時間 */
for (const [device, cpu, strict] of [
  ["パソコン", 1, true],
  ["スマートフォン", 4, false],
] as const) {
  test(`なめらかさ: 探して寄るアニメーション(一覧 → lacZ)、${device}、CPU 1/${cpu}`, async ({ browser }) => {
    const { page, close } = await newPage(browser, device, { cpu });
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("/");
    const map = page.getByTestId("map");
    await expect(map).toHaveAttribute("data-camera", /,/);
    await expect(map).not.toHaveAttribute("data-animating", /.*/, { timeout: 5000 });
    await page.getByTestId("search-button").click();
    await page.getByTestId("search-input").fill("lacZ");
    await expect(page.locator(".search-option").first()).toHaveAttribute("data-gene", /.+/);
    await page.evaluate(() => performance.clearMeasures("projectc:draw"));
    const recording = page.evaluate(
      () =>
        new Promise<number[]>((done) => {
          const c = document.querySelector("canvas")!;
          const ts: number[] = [];
          let started = false;
          const step = (t: number) => {
            if (c.dataset.animating) started = true;
            if (started) ts.push(t);
            if (started && !c.dataset.animating) done(ts.slice(1).map((x, k) => x - ts[k]!));
            else requestAnimationFrame(step);
          };
          requestAnimationFrame(step);
        }),
    );
    await page.getByTestId("search-input").press("Enter");
    const intervals = await recording;
    const draws = await page.evaluate(() => performance.getEntriesByName("projectc:draw").map((e) => e.duration));
    await close();
    const interval95 = pct(intervals, 0.95);
    const draw95 = pct(draws, 0.95);
    rows.push([
      "なめらかさ: 探して寄るアニメーション",
      `${device}、CPU 1/${cpu}`,
      `コマの間隔 p95 ${ms(interval95)} ms(最大 ${ms(Math.max(...intervals))})、描画 p50 ${ms(pct(draws, 0.5))} / p95 ${ms(draw95)} ms(${draws.length} 回)`,
      strict ? "間隔 p95 ≤ 17.5 ms、描画 p95 ≤ 8 ms" : "参考(描画 16 ms 以下)",
    ]);
    expect(intervals.length).toBeGreaterThan(20);
    if (strict) {
      expect(interval95).toBeLessThanOrEqual(17.5);
      expect(draw95).toBeLessThanOrEqual(8);
    }
  });
}
