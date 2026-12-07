// 架空の10株をブランチのプレビューで触るための、一時的な仕組み(DESIGN.md 4.7 の例外。P5-1 の確認用)。
// 確認が終わったら外す(手順は PROGRESS.md)。

/** 架空の10株を入れてよいビルドか: Cloudflare のブランチのプレビュー(`claude/…`)だけ。main・手元・名前なしは入れない */
export function isDemoBranch(branch: string | undefined): boolean {
  return typeof branch === "string" && branch.startsWith("claude/");
}

/** デモの部品のファイル(Vite が harness/many-strains-app.tsx から作る)。架空のデータは、この中だけに許す */
export const DEMO_CHUNK = /(^|\/)many-strains-app-[\w-]+\.js$/;

/** デモの入口の印(src/main.tsx の分岐の中にだけある文字) */
export const DEMO_ENTRY_TEXT = "demo=many";
