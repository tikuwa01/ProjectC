// テスト専用: 本物のデータとテスト専用の架空データを読む(アプリのコードからは import しない)。

import genesJson from "../../data/genes_initial.json";
import pccJson from "../../data/genes_initial.synechocystis-pcc6803.json";
import strainsJson from "../../data/strains.json";
import manyStrains from "../../tests/fixtures/many-strains.json";
import fictional from "../../tests/fixtures/strain-with-plasmids.json";
import shapesJson from "../../tests/fixtures/shapes.json";
import { createGeneStore } from "./geneStore";
import { parseGenes, parseStrains } from "./load";

export const MG_CHR = "ecoli-k12-mg1655:chr";
export const SYN = "synechocystis-pcc6803";
export const FICT = "test-fictional-plasmid-strain";
export const FICT_CHR = `${FICT}:chr`;
export const FICT_P1 = `${FICT}:p1`;
export const FICT_P2 = `${FICT}:p2`;

export function realData() {
  const strains = parseStrains(strainsJson);
  const replicons = strains.flatMap((s) => s.replicons);
  const genes = [
    ...parseGenes(genesJson, replicons, { defaultRepliconId: MG_CHR }),
    ...parseGenes(pccJson, replicons, { idPrefix: `init:${SYN}:` }),
  ];
  const store = createGeneStore(replicons);
  store.add(genes);
  return { strains, genes, store };
}

/** 準備中の枠(本物の一覧からは外した。2026-12-08)。架空の10株のデータの s10 を、本物の株の後ろに置く */
export const PLACEHOLDER = "test-fictional-s10";
export function realWithPlaceholder() {
  const strains = parseStrains(strainsJson);
  const [p] = parseStrains(manyStrains.strains.filter((s) => s.id === PLACEHOLDER));
  return [...strains, { ...p!, displayOrder: Math.max(...strains.map((s) => s.displayOrder)) + 1 }];
}

export function fictionalData() {
  const [strain] = parseStrains([fictional.strain]);
  const genes = parseGenes(fictional.genes, strain!.replicons, { idPrefix: "test:" });
  const store = createGeneStore(strain!.replicons);
  store.add(genes);
  return { strain: strain!, genes, store };
}

/** 体の形の確かめ用の架空の7株(tests/fixtures/shapes.json。harness/shapes・?demo=shapes と同じ) */
export function shapesData() {
  const strains = parseStrains(shapesJson.strains);
  const genes = parseGenes(
    shapesJson.genes,
    strains.flatMap((s) => s.replicons),
    { idPrefix: "test:" },
  );
  return { strains, genes };
}
