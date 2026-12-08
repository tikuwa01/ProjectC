// アプリが使う本物のデータの入口。初期データ(照合済み)と株のデータだけを読む。
// 全遺伝子のファイル(data/generated/)はここで読まない(DESIGN.md 7.5。ビルド後の確認で混入を検出する)。
// テスト専用の架空データ(tests/)も読まない(DESIGN.md 4.7)。

import strainsJson from "../../data/strains.json";
import { createGeneStore, type GeneStore } from "./geneStore";
import { DataError, parseGenes, parseStrains } from "./load";
import type { Gene, Strain } from "./types";

export const MG1655_CHROMOSOME_ID = "ecoli-k12-mg1655:chr";

/** 名前に株の id がない、最初からある初期データのファイル(MG1655)。名前は変えない(scripts・文書が指しているため) */
const LEGACY_FILE = "genes_initial.json";
const LEGACY_STRAIN = "ecoli-k12-mg1655";

/** data/ の初期データ。株ごとに `genes_initial.<株の id>.json`。ない株もある(P5、SPEC.md 7章) */
const INITIAL_MODULES = import.meta.glob("../../data/genes_initial*.json", { eager: true, import: "default" });

/** 初期データのファイル名 → 株の id(scripts/lib/strains.ts の initialFileStrainId と同じ決まり。tests/strains-lib.test.ts) */
export function initialFileStrainId(file: string): string | null {
  const m = /^genes_initial(?:\.(.+))?\.json$/.exec(file);
  if (!m) return null;
  return m[1] ?? LEGACY_STRAIN;
}

export interface AppData {
  strains: Strain[];
  genes: GeneStore;
}

/**
 * 初期データのファイル(パス → 中身)を、株ごとの遺伝子にする。
 * - ファイル名から株を決める(`genes_initial.<株の id>.json`、例外は `genes_initial.json` = MG1655)
 * - 遺伝子の id は、例外のファイルは `init:<名前>`、ほかは `init:<株の id>:<名前>`(URL に出るので変えない)
 * - repliconId のない遺伝子は、その株の染色体に置く。ほかの株の DNA 分子は指せない
 */
export function initialGenes(modules: Record<string, unknown>, strains: Strain[]): Gene[] {
  const out: Gene[] = [];
  for (const path of Object.keys(modules).sort()) {
    const file = path.split("/").pop()!;
    const strainId = initialFileStrainId(file);
    if (!strainId) throw new DataError(`初期データのファイル名が読めません: ${file}`);
    const strain = strains.find((s) => s.id === strainId);
    if (!strain) throw new DataError(`${file}: data/strains.json にない株です(${strainId})`);
    const chromosome = strain.replicons.find((r) => r.kind === "chromosome");
    out.push(
      ...parseGenes(modules[path], strain.replicons, {
        defaultRepliconId: chromosome?.id,
        idPrefix: file === LEGACY_FILE ? "init:" : `init:${strainId}:`,
      }),
    );
  }
  return out;
}

export function loadAppData(): AppData {
  const strains = parseStrains(strainsJson);
  const genes = createGeneStore(strains.flatMap((s) => s.replicons));
  genes.add(initialGenes(INITIAL_MODULES, strains));
  return { strains, genes };
}
