// 架空の10株(tests/fixtures/many-strains.json)を、本番と同じ MapView で描く(DESIGN.md 4.7)。
// テスト専用ページ(many-strains.html)と、ブランチのプレビューの `?demo=many`(P5-1 の確認用・一時的)が使う。

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import fictional from "../tests/fixtures/many-strains.json";
import { MapView } from "../src/map/MapView";
import { createGeneStore } from "../src/model/geneStore";
import { layoutList } from "../src/model/layout";
import { parseGenes, parseStrains } from "../src/model/load";

export interface ManyStrainsOptions {
  /** プレビューで開いたとき: 「架空のデータです」の帯と版の表示を出す */
  demo?: { buildInfo: string };
}

export function renderManyStrains(root: HTMLElement, opts: ManyStrainsOptions = {}): void {
  // 周辺の遺伝子のファイル(neighbors/TEST_….json)は置かず、fixture から返す。
  // 保存先(Supabase)には、架空の番号で問い合わせない(空で返す)
  const neighbors = fictional.neighbors as Record<string, unknown>;
  const realFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const m = /\/neighbors\/([^/?]+)\.json/.exec(url);
    if (m && decodeURIComponent(m[1]!) in neighbors) {
      return Promise.resolve(Response.json(neighbors[decodeURIComponent(m[1]!)]));
    }
    if (url.includes("/rest/v1/")) return Promise.resolve(Response.json([]));
    return realFetch(input, init);
  };

  const strains = parseStrains(fictional.strains);
  const replicons = strains.flatMap((s) => s.replicons);
  const genes = createGeneStore(replicons);
  genes.add(parseGenes(fictional.genes, replicons, { idPrefix: "test:" }));

  createRoot(root).render(
    <StrictMode>
      <MapView bacteria={layoutList(strains)} strains={strains} genes={genes} />
      {opts.demo && (
        <>
          <div className="demo-banner" data-testid="demo-banner" data-map-avoid role="note">
            架空のデータです(確認用。本番には出ません)
          </div>
          <div className="build-info" data-testid="build-info" data-map-avoid>
            {opts.demo.buildInfo} · 架空の10株
          </div>
        </>
      )}
    </StrictMode>,
  );
}
