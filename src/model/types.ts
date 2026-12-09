// 株・DNA 分子・遺伝子の型(docs/DESIGN.md 2章・3章)。

export type Strand = "+" | "-";
export type Check = "verified" | "unchecked";

/** 1始まり、両端を含む。start > end は原点(座標1)をまたぐ(DESIGN.md 2.4) */
export interface Position {
  start: number;
  end: number;
  strand: Strand;
}

export interface Replicon {
  id: string;
  kind: "chromosome" | "plasmid";
  name: string;
  /** present が true なら必ず数値 */
  length: number | null;
  circular: boolean;
  /** false なら「枠だけ + この株にはプラスミドなし」(F-04) */
  present: boolean;
  refSeqAccession: string | null;
}

/** present な DNA 分子(長さが必ずある) */
export type PresentReplicon = Replicon & { present: true; length: number };

/**
 * 細胞の形の型(SPEC.md 4章。P4 タスクA、Q-32)。rod = 桿菌(カプセル形)、coccus = 球菌(円)、
 * vibrio = 弧菌(曲がった管。環は体に沿う閉曲線)、spiral = らせん菌(波打つ管。環は円 + 座布団)
 */
export type CellShape = "rod" | "coccus" | "vibrio" | "spiral";

/** 体の形の数値(任意。SPEC.md 7章)。vibrio は aspect・bend、spiral は aspect・waves・amplitude */
export interface ShapeParams {
  /** 体の長さ ÷ 太さ */
  aspect?: number;
  /** 弧菌の曲がり(度) */
  bend?: number;
  /** らせん菌の波の数 */
  waves?: number;
  /** らせん菌の波の高さ(体の太さが 1) */
  amplitude?: number;
}

/** 菌の体の見た目(data/strains.json の appearance) */
export interface Appearance {
  shape: CellShape;
  /** 塗り・縁の色(#rrggbb) */
  fill: string;
  stroke: string;
  /** BacDive の cell shape の語(任意。[] は BacDive に記録なし、ないときは BacDive を見ていない。Q-32) */
  bacdiveCellShape?: string[];
  /** 体の形の数値(任意。vibrio・spiral だけ。ないときは型の既定) */
  shapeParams?: ShapeParams;
}

export interface Strain {
  id: string;
  scientificName: string | null;
  strainName: string | null;
  displayName: string;
  /** 短い名前(一覧で名前が重なるとき。例「MG1655」。SPEC.md 4章、P4 タスクB)。なければ短くしない */
  shortName: string | null;
  displayOrder: number;
  /** false なら準備中の枠(Q-11) */
  available: boolean;
  /** 遺伝子の番号(locusTag)の呼び名。例「b番号」「遺伝子番号(Kazusa)」(DESIGN.md 2.2、Q-18) */
  locusTagLabel: string | null;
  /** 体の形と色。null なら既定(桿菌・既定の色。準備中の枠とテスト専用のデータ) */
  appearance: Appearance | null;
  replicons: Replicon[];
}

interface GeneBase {
  id: string;
  repliconId: string;
  symbol: string;
  /** 名前を UniProt から取ったときだけ "uniprot"(NCBI に遺伝子名がない。SPEC.md Q-30) */
  symbolSource?: "uniprot";
  /** その株でよく使う遺伝子の番号(MG1655 は b番号、PCC 6803 は Kazusa の番号)。URL に使う */
  locusTag: string | null;
  /** NCBI RefSeq の locus_tag(locusTag と違う株だけ。URL で開くときの別名) */
  refSeqLocusTag?: string | null;
  synonyms: string[];
  position: Position | null;
}

/** 詳細のある遺伝子: 初期データ・訪問者の追加 */
export interface DetailedGene extends GeneBase {
  origin: "initial" | "visitor";
  proteinName: string | null;
  alias: string | null;
  roleTags: string[];
  description: string | null;
  uniprotId: string | null;
  uniprotCheck: Check;
  positionCheck: Check | null;
  /** 訪問者の追加分だけ: 追加された日時(ISO 8601)と出典の欄(SPEC.md 6章 Q-02) */
  createdAt?: string | null;
  sourceNote?: string | null;
}

/** 周辺の遺伝子(Q-13 用): 位置・向き・名前だけ。説明やタグはない(DESIGN.md 3章) */
export interface NeighborGene extends GeneBase {
  origin: "neighbor";
}

export type Gene = DetailedGene | NeighborGene;

/** 位置のある遺伝子 */
export type PlacedGene = Gene & { position: Position };

export function isPresent(r: Replicon): r is PresentReplicon {
  return r.present && r.length !== null;
}

export function isPlaced(g: Gene): g is PlacedGene {
  return g.position !== null;
}
