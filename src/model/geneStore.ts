// 遺伝子の集まり(PLAN.md P2 T2)。DNA 分子ごとに、位置で引ける形で持つ。
// 地図の描画と検索は、ここを通して遺伝子を取る。初期データ・訪問者の追加・周辺の遺伝子(Q-13)を、
// 種類を問わず add で足せる。

import { linearSegments } from "./geometry";
import type { Gene, PlacedGene, Replicon } from "./types";
import { isPlaced, isPresent } from "./types";

interface Segment {
  start: number;
  end: number;
  gene: PlacedGene;
}

interface RepliconIndex {
  length: number;
  /** start の順(同じなら locusTag・id の順) */
  genes: PlacedGene[];
  /** 原点で分けた区間を start の順に並べたもの(範囲の問い合わせ用) */
  segments: Segment[];
  maxSegmentLength: number;
  dirty: boolean;
}

export interface GeneStore {
  /** 遺伝子を足す。同じ id がすでにあればエラー */
  add(genes: Gene[]): void;
  /** その DNA 分子の、位置のある遺伝子(start の順) */
  all(repliconId: string): readonly PlacedGene[];
  /**
   * 弧 fromBp〜toBp(両端を含む。from > to なら原点をまたぐ)に一部でも重なる遺伝子(start の順)。
   * from と to が同じ値なら、その1塩基だけ。
   */
  inArc(repliconId: string, fromBp: number, toBp: number): PlacedGene[];
  findById(id: string): Gene | undefined;
  /**
   * 遺伝子の番号で探す(Q-18)。大文字・小文字は区別しない。locusTag のほか refSeqLocusTag でも見つける。
   * repliconIds を渡すと、その DNA 分子の遺伝子だけから探す(URL の遺伝子は株の中だけで探す。SPEC.md 4章)
   */
  findByLocusTag(locusTag: string, repliconIds?: ReadonlySet<string>): Gene | undefined;
  /** 位置のない遺伝子(地図には置けない。「位置不明」の一覧用) */
  unplaced(): readonly Gene[];
  size(): number;
}

function compareGenes(a: PlacedGene, b: PlacedGene): number {
  if (a.position.start !== b.position.start) return a.position.start - b.position.start;
  const ka = a.locusTag ?? a.id;
  const kb = b.locusTag ?? b.id;
  return ka < kb ? -1 : ka > kb ? 1 : 0;
}

export function createGeneStore(replicons: Replicon[]): GeneStore {
  const index = new Map<string, RepliconIndex>();
  for (const r of replicons) {
    if (isPresent(r)) index.set(r.id, { length: r.length, genes: [], segments: [], maxSegmentLength: 0, dirty: false });
  }
  const byId = new Map<string, Gene>();
  /** 小文字にした番号 → 遺伝子(足した順。locusTag と refSeqLocusTag の両方で引ける) */
  const byLocusTag = new Map<string, Gene[]>();
  const indexTag = (tag: string | null | undefined, g: Gene) => {
    if (!tag) return;
    const k = tag.toLowerCase();
    const list = byLocusTag.get(k);
    if (!list) byLocusTag.set(k, [g]);
    else if (!list.includes(g)) list.push(g);
  };
  const unplaced: Gene[] = [];

  function rebuild(ix: RepliconIndex): void {
    if (!ix.dirty) return;
    ix.genes.sort(compareGenes);
    ix.segments = ix.genes
      .flatMap((gene) => linearSegments(gene.position, ix.length).map((s) => ({ ...s, gene })))
      .sort((a, b) => a.start - b.start);
    ix.maxSegmentLength = ix.segments.reduce((m, s) => Math.max(m, s.end - s.start + 1), 0);
    ix.dirty = false;
  }

  function get(repliconId: string): RepliconIndex {
    const ix = index.get(repliconId);
    if (!ix) throw new Error(`present な DNA 分子ではありません: ${repliconId}`);
    rebuild(ix);
    return ix;
  }

  return {
    add(genes) {
      const seen = new Set<string>();
      for (const g of genes) {
        if (byId.has(g.id) || seen.has(g.id)) throw new Error(`遺伝子の id が重複しています: ${g.id}`);
        if (!index.has(g.repliconId))
          throw new Error(`遺伝子 ${g.id}: present な DNA 分子ではありません(${g.repliconId})`);
        seen.add(g.id);
      }
      for (const g of genes) {
        byId.set(g.id, g);
        indexTag(g.locusTag, g);
        indexTag(g.refSeqLocusTag, g);
        if (isPlaced(g)) {
          const ix = index.get(g.repliconId)!;
          ix.genes.push(g);
          ix.dirty = true;
        } else {
          unplaced.push(g);
        }
      }
    },

    all(repliconId) {
      return get(repliconId).genes;
    },

    inArc(repliconId, fromBp, toBp) {
      const ix = get(repliconId);
      const hits = new Set<PlacedGene>();
      for (const q of linearSegments({ start: fromBp, end: toBp }, ix.length)) {
        // start <= q.end の最後の区間を二分探索で探し、そこから前へ、一番長い区間の分だけさかのぼる
        let lo = 0;
        let hi = ix.segments.length;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (ix.segments[mid]!.start <= q.end) lo = mid + 1;
          else hi = mid;
        }
        for (let i = lo - 1; i >= 0; i--) {
          const s = ix.segments[i]!;
          if (s.start < q.start - ix.maxSegmentLength) break;
          if (s.end >= q.start) hits.add(s.gene);
        }
      }
      return [...hits].sort(compareGenes);
    },

    findById: (id) => byId.get(id),
    findByLocusTag(tag, repliconIds) {
      const list = byLocusTag.get(tag.toLowerCase()) ?? [];
      // その株でよく使う番号(locusTag)での一致を、RefSeq の番号での一致より先にする
      const ok = list.filter((g) => !repliconIds || repliconIds.has(g.repliconId));
      return ok.find((g) => g.locusTag?.toLowerCase() === tag.toLowerCase()) ?? ok[0];
    },
    unplaced: () => unplaced,
    size: () => byId.size,
  };
}
