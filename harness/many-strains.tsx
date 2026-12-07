// テスト専用ページ(DESIGN.md 4.7、P5-1)。架空の10株(準備中1つを含む)を、本番と同じ MapView で描く。
// 株を増やしたときの一覧の折り返し(6株目から2行目)・初期データ0件の株・プラスミドの多い株を確かめる。
// vite.harness.config.ts の開発サーバーで、画面のテストのときだけ開く。配信用のビルドには入らない。

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import fictional from "../tests/fixtures/many-strains.json";
import { MapView } from "../src/map/MapView";
import { createGeneStore } from "../src/model/geneStore";
import { layoutList } from "../src/model/layout";
import { parseGenes, parseStrains } from "../src/model/load";
import "../src/styles.css";

// 周辺の遺伝子のファイル(neighbors/TEST_….json)は置かず、このページの中で fixture から返す
const neighbors = fictional.neighbors as Record<string, unknown>;
const realFetch = window.fetch.bind(window);
window.fetch = (input, init) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const m = /\/neighbors\/([^/?]+)\.json/.exec(url);
  if (m && decodeURIComponent(m[1]!) in neighbors) {
    return Promise.resolve(Response.json(neighbors[decodeURIComponent(m[1]!)]));
  }
  return realFetch(input, init);
};

const strains = parseStrains(fictional.strains);
const replicons = strains.flatMap((s) => s.replicons);
const genes = createGeneStore(replicons);
genes.add(parseGenes(fictional.genes, replicons, { idPrefix: "test:" }));

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <MapView bacteria={layoutList(strains)} strains={strains} genes={genes} />
  </StrictMode>,
);
