// テスト専用ページ(DESIGN.md 4.7、P5-1)。架空の10株(準備中1つを含む)を、本番と同じ MapView で描く。
// 株を増やしたときの一覧の折り返し(6株目から2行目)・初期データ0件の株・プラスミドの多い株を確かめる。
// vite.harness.config.ts の開発サーバーで、画面のテストのときだけ開く。

import { renderManyStrains } from "./many-strains-app";
import "../src/styles.css";

renderManyStrains(document.getElementById("root")!);
