// アプリが使う本物のデータの入口。初期データ(照合済み)と株のデータだけを読む。
// 全遺伝子のファイル(data/generated/)はここで読まない(DESIGN.md 7.5。ビルド後の確認で混入を検出する)。
// テスト専用の架空データ(tests/)も読まない(DESIGN.md 4.7)。

import genesJson from "../../data/genes_initial.json";
import strainsJson from "../../data/strains.json";
import { createGeneStore, type GeneStore } from "./geneStore";
import { parseGenes, parseStrains } from "./load";
import type { Strain } from "./types";

export const MG1655_CHROMOSOME_ID = "ecoli-k12-mg1655:chr";

export interface AppData {
  strains: Strain[];
  genes: GeneStore;
}

export function loadAppData(): AppData {
  const strains = parseStrains(strainsJson);
  const replicons = strains.flatMap((s) => s.replicons);
  const genes = createGeneStore(replicons);
  genes.add(parseGenes(genesJson, replicons, { defaultRepliconId: MG1655_CHROMOSOME_ID }));
  return { strains, genes };
}
