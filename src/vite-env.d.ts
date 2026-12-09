/// <reference types="vite/client" />

/** ビルド時に埋め込む「ブランチ @ コミット」(vite.config.ts) */
declare const __BUILD_INFO__: string;

/** 架空の体の形の7株をブランチのプレビューに入れるか(vite.config.ts。段階 (2) の確認用・一時的) */
declare const __DEMO_SHAPES__: boolean;
