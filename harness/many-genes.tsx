// テスト専用ページ(DESIGN.md 4.7、docs/PERFORMANCE.md)。架空の株に、架空の遺伝子 1,000件を置く。
// SPEC.md 6章の性能の目安「遺伝子が1,000件までのとき、パン・ズームがなめらか」を測るため(e2e/perf.spec.ts)。
// 遺伝子は固定の乱数で作るので、毎回同じ。配信用のビルドには入らない。

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import fictional from "../tests/fixtures/strain-with-plasmids.json";
import { MapView } from "../src/map/MapView";
import { createGeneStore } from "../src/model/geneStore";
import { layoutList } from "../src/model/layout";
import { parseStrains } from "../src/model/load";
import type { DetailedGene } from "../src/model/types";
import "../src/styles.css";

export const MANY_GENES = 1000;

/** 固定の種の乱数(mulberry32) */
function random(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const strains = parseStrains([fictional.strain]);
const replicons = strains.flatMap((s) => s.replicons);
const chr = replicons.find((r) => r.kind === "chromosome")!;
const rand = random(20261204);
const genes = createGeneStore(replicons);
const list: DetailedGene[] = [];
for (let i = 0; i < MANY_GENES; i++) {
  const len = 300 + Math.floor(rand() * 2700);
  const start = 1 + Math.floor(rand() * (chr.length! - len));
  list.push({
    id: `test:many:${i}`,
    repliconId: chr.id,
    symbol: `tst${i.toString(36)}`,
    locusTag: `TSTM_${String(i).padStart(4, "0")}`,
    synonyms: [],
    position: { start, end: start + len - 1, strand: rand() < 0.5 ? "+" : "-" },
    origin: "initial",
    proteinName: null,
    alias: null,
    roleTags: [],
    description: null,
    uniprotId: null,
    uniprotCheck: "unchecked",
    positionCheck: "unchecked",
  });
}
genes.add(list);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <MapView bacteria={layoutList(strains)} strains={strains} genes={genes} />
  </StrictMode>,
);
