// テスト専用ページ(DESIGN.md 4.7、体の形の型 段階 (2))。架空の7株(弧菌3・らせん菌2・桿菌・球菌)を、本番と同じ MapView で描く。
// vite.harness.config.ts の開発サーバーで、画面のテストのときだけ開く。

import { renderShapes } from "./shapes-app";
import "../src/styles.css";

renderShapes(document.getElementById("root")!);
