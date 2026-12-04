// テスト専用: 本物のデータとテスト専用の架空データを読む(アプリのコードからは import しない)。

import genesJson from "../../data/genes_initial.json";
import pccJson from "../../data/genes_initial.synechocystis-pcc6803.json";
import strainsJson from "../../data/strains.json";
import fictional from "../../tests/fixtures/strain-with-plasmids.json";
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

export function fictionalData() {
  const [strain] = parseStrains([fictional.strain]);
  const genes = parseGenes(fictional.genes, strain!.replicons, { idPrefix: "test:" });
  const store = createGeneStore(strain!.replicons);
  store.add(genes);
  return { strain: strain!, genes, store };
}
