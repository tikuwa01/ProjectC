// favicon と共有の画像(OGP)を、assets-src/ の SVG(自分で描いた図。SPEC.md 6章 Q-45)から作る。
// 使い方: npx tsx scripts/make-icons.ts
// 作るもの: public/favicon.svg・favicon.ico(32px の PNG を ICO に包む)・apple-touch-icon.png(180px)・og.png(1200×630)

import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const SRC = "assets-src";
const OUT = "public";

/** SVG を、指定した大きさの PNG にする(背景の色を付けるときは bg) */
async function render(svg: string, width: number, height: number, bg = "transparent", pad = 0): Promise<Buffer> {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    const img = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
    await page.setContent(
      `<html><body style="margin:0;background:${bg}"><img src="${img}" style="display:block;box-sizing:border-box;padding:${pad}px;width:${width}px;height:${height}px"></body></html>`,
    );
    await page.locator("img").evaluate((el: HTMLImageElement) => el.decode());
    return await page.screenshot({ omitBackground: bg === "transparent", type: "png" });
  } finally {
    await browser.close();
  }
}

/** PNG 1枚を入れた ICO(Windows Vista 以降と主なブラウザが読める形) */
function pngToIco(png: Buffer, size: number): Buffer {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);
  const entry = Buffer.alloc(16);
  entry.writeUInt8(size >= 256 ? 0 : size, 0);
  entry.writeUInt8(size >= 256 ? 0 : size, 1);
  entry.writeUInt8(0, 2);
  entry.writeUInt8(0, 3);
  entry.writeUInt16LE(1, 4);
  entry.writeUInt16LE(32, 6);
  entry.writeUInt32LE(png.length, 8);
  entry.writeUInt32LE(6 + 16, 12);
  return Buffer.concat([header, entry, png]);
}

const icon = readFileSync(`${SRC}/icon.svg`, "utf8");
const og = readFileSync(`${SRC}/og.svg`, "utf8");

copyFileSync(`${SRC}/icon.svg`, `${OUT}/favicon.svg`);
writeFileSync(`${OUT}/favicon.ico`, pngToIco(await render(icon, 32, 32), 32));
// ホーム画面のアイコンは透けない背景にする(iOS は透明を黒で塗るため)
writeFileSync(`${OUT}/apple-touch-icon.png`, await render(icon, 180, 180, "#f9fafb", 14));
writeFileSync(`${OUT}/og.png`, await render(og, 1200, 630, "#f9fafb"));
console.log("public/ に favicon.svg・favicon.ico・apple-touch-icon.png・og.png を作りました");
