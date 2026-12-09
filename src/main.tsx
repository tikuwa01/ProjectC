import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles.css";

const root = document.getElementById("root");
if (!root) throw new Error("#root がありません");

// 架空の体の形の7株(体の形の型 段階 (2) の確認用・一時的。DESIGN.md 4.7 の例外)。__DEMO_SHAPES__ はブランチのプレビューの
// ビルドだけ true。false のビルドでは、この分岐ごと消えて、架空のデータは配信物に入らない(scripts/check-dist.ts で確かめる)
if (__DEMO_SHAPES__ && /(^|[?&#])demo=shapes(&|$)/.test(window.location.search + window.location.hash)) {
  // 注目点を URL に書くときクエリは消えるので、ハッシュに移す(ハッシュは残る)
  const q = new URLSearchParams(window.location.search);
  if (q.get("demo") === "shapes") {
    q.delete("demo");
    const rest = q.toString();
    window.history.replaceState(
      window.history.state,
      "",
      `${window.location.pathname}${rest ? `?${rest}` : ""}#demo=shapes`,
    );
  }
  void import("../harness/shapes-app").then((m) => m.renderShapes(root, { demo: { buildInfo: __BUILD_INFO__ } }));
} else {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
