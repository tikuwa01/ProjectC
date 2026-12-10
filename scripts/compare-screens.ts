// 直す前と後のビルドを同じ場面で撮り、画素と地図の data 属性が同じかを比べる(体の形の型 段階 (1)。
// 段階 (2)(3) でも使う。docs/BODY_SHAPES_PLAN.md 8章)。画像はコミットしない(--out に書く)。
//
// 使い方:
//   1. 2つのビルドを、画面のテストと同じ偽の保存先で作る(本物の保存先にはつながない)
//      VITE_SUPABASE_URL=https://supabase.e2e.invalid VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_e2e npx vite build --outDir <dir>
//      (直す前は git worktree などで前のコードを取り出して、同じようにビルドする)
//   2. npx tsx scripts/compare-screens.ts --before <直す前の dir> --after <直した後の dir> [--out <画像の dir>] [--only <場面の名前の一部>]
//      [--hide <CSS セレクター>](撮る前に、その部品を見えなくし、data 属性の比べからも除く。新しく足した部品を除いて比べるとき。予定④)
// 違いがあれば、その場面の before/after/diff の PNG を --out に書き、終了コード 1 で終わる。

import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { extname, join, resolve } from "node:path";
import { type Browser, type BrowserContextOptions, chromium, type Page } from "@playwright/test";

const E2E_SUPABASE = "https://supabase.e2e.invalid";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const beforeDir = arg("before");
const afterDir = arg("after");
const outDir = resolve(arg("out") ?? "compare-screens-out");
const only = arg("only");
const hide = arg("hide");
if (!beforeDir || !afterDir) {
  console.error("--before <dir> と --after <dir> が必要です(使い方はこのファイルの頭)");
  process.exit(2);
}

const TYPES: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".txt": "text/plain",
  ".webmanifest": "application/manifest+json",
};

/** ビルドの出力を配る小さいサーバー(見つからない道は index.html) */
function serve(dir: string, port: number): Promise<Server> {
  const root = resolve(dir);
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
    let file = join(root, path);
    if (!file.startsWith(root) || !existsSync(file) || statSync(file).isDirectory()) file = join(root, "index.html");
    res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
    createReadStream(file).pipe(res);
  });
  return new Promise((ok) => server.listen(port, "127.0.0.1", () => ok(server)));
}

const MG = "ecoli-k12-mg1655";
const SYN = "synechocystis-pcc6803";
const BSU = "bsubtilis-168";
const SAU = "saureus-nctc8325";
const S7942 = "synechococcus-pcc7942";

interface Scene {
  name: string;
  url: string;
  /** 開いたあとの操作(寄る・モード・探す) */
  act?: (page: Page) => Promise<void>;
}

/** 地図の真ん中でホイールを回して寄る */
const zoomIn = (steps: number) => async (page: Page) => {
  const box = (await page.getByTestId("map").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  for (let i = 0; i < steps; i++) {
    await page.mouse.wheel(0, -300);
    await page.waitForTimeout(60);
  }
};

const SCENES: Scene[] = [
  { name: "list", url: "/" },
  ...[MG, SYN, BSU, SAU, S7942].map((s) => ({ name: `strain-${s}`, url: `/?strain=${s}` })),
  { name: "gene-lacZ", url: `/?strain=${MG}&gene=b0344` },
  { name: "gene-thrL-origin", url: `/?strain=${MG}&gene=b0002` },
  { name: "gene-kaiA", url: `/?strain=${S7942}&gene=Synpcc7942_1218` },
  { name: "gene-pSYSM-chrA", url: `/?strain=${SYN}&gene=slr5038` },
  { name: "gene-pSYSA-recD2-crosses-origin", url: `/?strain=${SYN}&gene=sll7106` },
  { name: "gene-sau-0001", url: `/?strain=${SAU}&gene=SAOUHSC_00001` },
  { name: "gene-lacZ-deep", url: `/?strain=${MG}&gene=b0344`, act: zoomIn(8) },
  { name: "tags-list-photosystem-ii", url: "/?tags=photosystem-ii" },
  { name: "tags-7942-photosynthesis", url: `/?strain=${S7942}&tags=photosynthesis` },
  { name: "tags-mg-lactose", url: `/?strain=${MG}&tags=lactose-catabolism` },
  { name: "tags-sau-virulence", url: `/?strain=${SAU}&tags=virulence` },
  {
    name: "emphasis-lacZ",
    url: `/?strain=${MG}&gene=b0344`,
    act: async (page) => {
      await page.getByTestId("mode-emphasis").click();
    },
  },
  {
    name: "search-dna",
    url: `/?strain=${MG}`,
    act: async (page) => {
      await page.getByTestId("search-button").click();
      await page.getByTestId("search-input").fill("dna");
    },
  },
];

const VIEWPORTS: { name: string; options: BrowserContextOptions }[] = [
  { name: "desktop-1280x800", options: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 } },
  {
    name: "phone-390x844",
    options: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true },
  },
  {
    name: "phone-320x568",
    options: { viewport: { width: 320, height: 568 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true },
  },
];

/** data 属性のある要素をすべて(地図のカメラ・体・環・ラベルの一覧など)。属性は名前の順 */
function readAttrs(page: Page): Promise<string> {
  return page.evaluate(
    (hidden) =>
      [...document.querySelectorAll("*")]
        .map((el) => {
          // --hide で見えなくした部品(と、その中)は data 属性の比べからも除く
          if (hidden && el.closest(hidden)) return "";
          // 属性の並びは要素を使い回すと変わるので、名前の順にする
          const data = [...el.attributes]
            .filter((a) => a.name.startsWith("data-") || a.name === "aria-label")
            .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
          if (data.length === 0) return "";
          return `${el.tagName.toLowerCase()} ${data.map((a) => `${a.name}=${JSON.stringify(a.value)}`).join(" ")}`;
        })
        .filter((s) => s !== "")
        .join("\n"),
    hide ?? "",
  );
}

/**
 * アニメーション(寄る・遺伝子強調への切り替え)が終わり、描き直しが落ち着くまで待つ。
 * 周辺の遺伝子の読み込み・探す文字の絞り込みで描き直すことがあるので、data 属性が 2回続けて同じになるまで見る
 */
async function settle(page: Page): Promise<string> {
  await page.getByTestId("map").waitFor();
  let last = "";
  for (let i = 0; i < 40; i++) {
    await page.waitForFunction(() => {
      const c = document.querySelector('[data-testid="map"]') as HTMLElement | null;
      return !!c?.dataset.camera && c.dataset.animating === undefined && c.dataset.emphasisAnimating === undefined;
    });
    // 周辺の遺伝子のファイルの読み込みが終わるまで(読み込むと目盛りが増える)
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await page.waitForTimeout(300);
    const now = await readAttrs(page);
    if (now === last) return now;
    last = now;
  }
  throw new Error("描き直しが落ち着かない");
}

interface Shot {
  png: Buffer;
  attrs: string;
}

async function shoot(browser: Browser, base: string, vp: BrowserContextOptions, scene: Scene): Promise<Shot> {
  const context = await browser.newContext(vp);
  const page = await context.newPage();
  // 保存先は「0件」と答える(画面のテストと同じ)。ほかの外への通信は止める
  await page.route("**/*", (r) => {
    const url = r.request().url();
    if (url.startsWith(E2E_SUPABASE)) return r.fulfill({ json: [] });
    if (url.startsWith(base)) return r.continue();
    return r.abort();
  });
  await page.goto(base + scene.url);
  await settle(page);
  if (scene.act) {
    await scene.act(page);
    await settle(page);
  }
  if (hide) await page.addStyleTag({ content: `${hide} { visibility: hidden !important; }` });
  const png = await page.screenshot({ animations: "disabled", caret: "hide" });
  const attrs = await readAttrs(page);
  await context.close();
  return { png, attrs };
}

/** 2枚の PNG の違う画素の数と、違う所を赤くした PNG(ブラウザの canvas で比べる) */
async function diffPixels(browser: Browser, a: Buffer, b: Buffer): Promise<{ count: number; png: Buffer | null }> {
  const page = await browser.newPage();
  // tsx(esbuild)が関数の名前を付ける手助け __name を差し込むので、ページの側にも用意する
  await page.evaluate("globalThis.__name = (f) => f");
  const result = await page.evaluate(
    async ([a64, b64]) => {
      const load = async (s: string) => {
        const img = new Image();
        img.src = `data:image/png;base64,${s}`;
        await img.decode();
        return img;
      };
      const [ia, ib] = await Promise.all([load(a64!), load(b64!)]);
      const w = Math.max(ia.width, ib.width);
      const h = Math.max(ia.height, ib.height);
      const read = (img: HTMLImageElement) => {
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        const ctx = c.getContext("2d")!;
        ctx.drawImage(img, 0, 0);
        return ctx.getImageData(0, 0, w, h);
      };
      const da = read(ia);
      const db = read(ib);
      const out = new ImageData(w, h);
      let count = 0;
      for (let i = 0; i < da.data.length; i += 4) {
        const same =
          da.data[i] === db.data[i] &&
          da.data[i + 1] === db.data[i + 1] &&
          da.data[i + 2] === db.data[i + 2] &&
          da.data[i + 3] === db.data[i + 3];
        if (!same) count++;
        out.data[i] = same ? da.data[i]! * 0.3 + 178 : 255;
        out.data[i + 1] = same ? da.data[i + 1]! * 0.3 + 178 : 0;
        out.data[i + 2] = same ? da.data[i + 2]! * 0.3 + 178 : 0;
        out.data[i + 3] = 255;
      }
      if (count === 0) return { count, png: null };
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      c.getContext("2d")!.putImageData(out, 0, 0);
      return { count, png: c.toDataURL("image/png").split(",")[1]! };
    },
    [a.toString("base64"), b.toString("base64")],
  );
  await page.close();
  return { count: result.count, png: result.png ? Buffer.from(result.png, "base64") : null };
}

/** data-marks(描いた目盛りの一覧)を除く */
function withoutMarks(text: string): string {
  return text.replace(/ data-marks="[^"]*"/g, "");
}

/** 文字の中の小数を6桁で丸める */
function roundNumbers(text: string): string {
  return text.replace(/-?\d+\.\d+(?:e-?\d+)?/g, (m) => {
    const v = Math.round(Number(m) * 1e6) / 1e6;
    return String(Object.is(v, -0) ? 0 : v);
  });
}

const ATTEMPTS = 3;

interface Compared {
  same: boolean;
  note: string;
  attempt: number;
  count: number;
  diffPng: Buffer | null;
  sameAttrs: boolean;
  before: Shot;
  after: Shot;
}

/** 2つの撮影を比べる */
async function compare(browser: Browser, before: Shot, after: Shot, attempt: number): Promise<Compared> {
  const samePng = before.png.equals(after.png);
  const { count, png } = samePng ? { count: 0, png: null } : await diffPixels(browser, before.png, after.png);
  const exactAttrs = before.attrs === after.attrs;
  // アニメーションのコマの時間で、カメラなどに 1e-12 ほどの丸めの差が出る場面がある(遺伝子強調への切り替え)。
  // 数を小数6桁で丸めて同じなら、data 属性は同じとみなす(丸めの差だけだったことは表示する)
  const sameAttrs = exactAttrs || roundNumbers(before.attrs) === roundNumbers(after.attrs);
  // 描いた目盛りの一覧(data-marks)は、開くときのアニメーションの途中で周辺の遺伝子のファイルを読みに行くかが
  // コマの時間で変わるため、直す前どうしでも画面の外の目盛りの数が変わることがある(2026-12-08 に確かめた)。
  // 画素が同じで、data-marks のほかが同じなら、同じとみなす(そうだったことは表示する)
  const marksOnly = !sameAttrs && roundNumbers(withoutMarks(before.attrs)) === roundNumbers(withoutMarks(after.attrs));
  const note = marksOnly
    ? "(data-marks だけ違う: 周辺の遺伝子の読み込みの早さ)"
    : exactAttrs
      ? ""
      : "(data 属性は数の丸めの差だけ)";
  return {
    same: count === 0 && (sameAttrs || marksOnly),
    note,
    attempt,
    count,
    diffPng: png,
    sameAttrs,
    before,
    after,
  };
}

const PORTS = { before: 4180, after: 4181 };
const servers = [await serve(beforeDir, PORTS.before), await serve(afterDir, PORTS.after)];
const browser = await chromium.launch();
let differ = 0;
let total = 0;
try {
  for (const vp of VIEWPORTS) {
    for (const scene of SCENES) {
      const name = `${vp.name}__${scene.name}`;
      if (only && !name.includes(only)) continue;
      total++;
      // 直す前どうしでも、読み込みの早さでラベルの置き方が変わる場面がある(「探す」の dna。2026-12-08 に確かめた)。
      // 違ったら撮り直し、ATTEMPTS 回のうち1回でも同じなら同じとみなす(何回目かを表示する)
      let last: Compared | null = null;
      for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
        const before = await shoot(browser, `http://127.0.0.1:${PORTS.before}`, vp.options, scene);
        const after = await shoot(browser, `http://127.0.0.1:${PORTS.after}`, vp.options, scene);
        last = await compare(browser, before, after, attempt);
        if (last.same) break;
      }
      const r = last!;
      if (r.same) {
        console.log(`同じ  ${name}${r.note}${r.attempt > 1 ? `(${r.attempt} 回目で一致)` : ""}`);
        continue;
      }
      differ++;
      mkdirSync(outDir, { recursive: true });
      writeFileSync(join(outDir, `${name}.before.png`), r.before.png);
      writeFileSync(join(outDir, `${name}.after.png`), r.after.png);
      if (r.diffPng) writeFileSync(join(outDir, `${name}.diff.png`), r.diffPng);
      if (!r.sameAttrs) {
        writeFileSync(join(outDir, `${name}.before.attrs.txt`), r.before.attrs);
        writeFileSync(join(outDir, `${name}.after.attrs.txt`), r.after.attrs);
      }
      console.log(
        `違う  ${name}: 画素 ${r.count} 個、data 属性 ${r.sameAttrs ? "同じ" : "違う"}(${ATTEMPTS} 回撮って)`,
      );
    }
  }
} finally {
  await browser.close();
  for (const s of servers) s.close();
}
console.log(`\n場面 ${total} 個のうち、違うもの ${differ} 個${differ > 0 ? `(画像は ${outDir})` : ""}`);
process.exit(differ > 0 ? 1 : 0);
