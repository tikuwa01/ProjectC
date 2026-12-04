// テスト専用ページ(DESIGN.md 4.7)。架空の株(プラスミド2本)を、本番と同じ MapView で描く。
// vite.harness.config.ts の開発サーバーで、画面のテストのときだけ開く。配信用のビルドには入らない。

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import fictional from "../tests/fixtures/strain-with-plasmids.json";
import { MapView } from "../src/map/MapView";
import { createGeneStore } from "../src/model/geneStore";
import { layoutList } from "../src/model/layout";
import { parseGenes, parseStrains } from "../src/model/load";
import "../src/styles.css";

const strains = parseStrains([fictional.strain]);
const replicons = strains.flatMap((s) => s.replicons);
const genes = createGeneStore(replicons);
genes.add(parseGenes(fictional.genes, replicons, { idPrefix: "test:" }));

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <MapView bacteria={layoutList(strains)} strains={strains} genes={genes} />
  </StrictMode>,
);
