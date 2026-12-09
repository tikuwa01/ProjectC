// テスト専用ページ(DESIGN.md 4.7、体の形の型 段階 (2))。体の形の確かめ用の架空の7株(tests/fixtures/shapes.json。
// 弧菌3・らせん菌2・桿菌・球菌)を、本番と同じ MapView で描く。vite.harness.config.ts の開発サーバーで、画面のテストのときだけ開く。

import { StrictMode, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import fictional from "../tests/fixtures/shapes.json";
import { MapView } from "../src/map/MapView";
import { createGeneStore } from "../src/model/geneStore";
import { layoutList, listPerRow } from "../src/model/layout";
import { parseGenes, parseStrains } from "../src/model/load";
import "../src/styles.css";

function renderShapes(root: HTMLElement): void {
  // 架空の番号では、周辺の遺伝子のファイルにも保存先(Supabase)にも問い合わせない
  const realFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (/\/neighbors\/TEST_[^/]*\.json/.test(url)) return Promise.resolve(new Response(null, { status: 404 }));
    if (url.includes("/rest/v1/")) return Promise.resolve(Response.json([]));
    return realFetch(input, init);
  };

  const strains = parseStrains(fictional.strains);
  const replicons = strains.flatMap((s) => s.replicons);
  const genes = createGeneStore(replicons);
  genes.add(parseGenes(fictional.genes, replicons, { idPrefix: "test:" }));

  function ShapesMap() {
    // 本番(App)と同じく、画面の幅で一覧の1行の数を変える
    const [perRow, setPerRow] = useState(() => listPerRow(window.innerWidth));
    useEffect(() => {
      const onResize = () => setPerRow(listPerRow(window.innerWidth));
      window.addEventListener("resize", onResize);
      return () => window.removeEventListener("resize", onResize);
    }, []);
    const bacteria = useMemo(() => layoutList(strains, perRow), [perRow]);
    return <MapView key={perRow} bacteria={bacteria} strains={strains} genes={genes} />;
  }

  createRoot(root).render(
    <StrictMode>
      <ShapesMap />
    </StrictMode>,
  );
}

renderShapes(document.getElementById("root")!);
