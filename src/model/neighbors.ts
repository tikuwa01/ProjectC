// 周辺の遺伝子(Q-13。DESIGN.md 7.5): b番号・名前・位置・鎖だけの軽いファイルを、
// L2 の近くまで寄ったときに1回だけ読み、遺伝子の集まりに足す。説明はなく、P2 では押せない。

import type { GeneStore } from "./geneStore";
import type { NeighborGene, PresentReplicon, Replicon } from "./types";
import { isPresent } from "./types";

/** どこかの環で 1px あたりの塩基数がこれ以下になったら読み始める */
export const NEIGHBORS_LOAD_BP_PER_PX = 200;
/** 1px あたりの塩基数がこれ以下のときだけ描く(L1 では描かない) */
export const NEIGHBORS_SHOW_BP_PER_PX = 50;

const FIELDS = ["locusTag", "symbol", "start", "end", "strand"];
/** 名前を UniProt から取った遺伝子がある株の形(その行だけ6つ目が "uniprot"。SPEC.md Q-30) */
const FIELDS_WITH_SOURCE = [...FIELDS, "symbolSource"];

export function neighborsUrl(base: string, accession: string): string {
  return `${base.endsWith("/") ? base : base + "/"}neighbors/${encodeURIComponent(accession)}.json`;
}

export const neighborId = (locusTag: string) => `ncbi:${locusTag}`;

/**
 * 軽いファイル → 周辺の遺伝子。形が違えば null(何も足さない)。
 * 遺伝子の集まりに同じ b番号がすでにある遺伝子(初期データ)は除く。
 */
export function parseNeighbors(doc: unknown, replicon: PresentReplicon, store: GeneStore): NeighborGene[] | null {
  if (typeof doc !== "object" || doc === null) return null;
  const { meta, genes } = doc as { meta?: Record<string, unknown>; genes?: unknown };
  if (!meta || meta.accession !== replicon.refSeqAccession || meta.length !== replicon.length) return null;
  const fields = JSON.stringify(meta.fields);
  const withSource = fields === JSON.stringify(FIELDS_WITH_SOURCE);
  if ((fields !== JSON.stringify(FIELDS) && !withSource) || !Array.isArray(genes)) return null;
  const out: NeighborGene[] = [];
  const seen = new Set<string>();
  for (const r of genes as unknown[]) {
    if (!Array.isArray(r)) return null;
    if (r.length !== 5 && !(withSource && r.length === 6 && r[5] === "uniprot")) return null;
    const [locusTag, symbol, start, end, strand] = r as unknown[];
    if (typeof locusTag !== "string" || typeof symbol !== "string") return null;
    if (!Number.isInteger(start) || !Number.isInteger(end) || (strand !== "+" && strand !== "-")) return null;
    const s = start as number;
    const e = end as number;
    if (s < 1 || e < 1 || s > replicon.length || e > replicon.length) return null;
    if (seen.has(locusTag) || store.findByLocusTag(locusTag)) continue;
    seen.add(locusTag);
    out.push({
      id: neighborId(locusTag),
      repliconId: replicon.id,
      symbol,
      ...(r.length === 6 ? { symbolSource: "uniprot" as const } : {}),
      locusTag,
      synonyms: [],
      position: { start: s, end: e, strand },
      origin: "neighbor",
    });
  }
  return out;
}

export interface NeighborLoader {
  /** その DNA 分子の周辺の遺伝子を(まだなら)読み始める。読めて足したら onLoaded を呼ぶ */
  request(repliconId: string): void;
  /** 読み終えて足した DNA 分子か */
  loaded(repliconId: string): boolean;
  /** 読み終える(読めなかった)のを待つ。まだ読み始めていなければ読み始める */
  ensure(repliconId: string): Promise<void>;
  /** すべての DNA 分子を読み始め、全部が済むのを待つ(「探す」を初めて開いたとき。F-08) */
  ensureAll(): Promise<void>;
}

export function createNeighborLoader(
  replicons: Replicon[],
  store: GeneStore,
  options: {
    base: string;
    fetch: (url: string) => Promise<{ ok: boolean; json(): Promise<unknown> }>;
    onLoaded: () => void;
  },
): NeighborLoader {
  const pending = new Map<string, Promise<void>>();
  const done = new Set<string>();
  const load = (repliconId: string): Promise<void> => {
    const known = pending.get(repliconId);
    if (known) return known;
    const replicon = replicons.find((r) => r.id === repliconId);
    // アクセッション番号のない DNA 分子(テスト専用の架空の株など)は読みに行かない
    if (!replicon || !isPresent(replicon) || !replicon.refSeqAccession) {
      const none = Promise.resolve();
      pending.set(repliconId, none);
      return none;
    }
    const p = options
      .fetch(neighborsUrl(options.base, replicon.refSeqAccession))
      .then((res) => (res.ok ? res.json() : null))
      .then((doc) => {
        const genes = doc === null ? null : parseNeighbors(doc, replicon, store);
        if (!genes) return;
        store.add(genes);
        done.add(repliconId);
        options.onLoaded();
      })
      // 読めなかったときは、いまの表示(初期データだけ)のまま。エラーは出さない(Q-13)
      .catch(() => {});
    pending.set(repliconId, p);
    return p;
  };
  return {
    request(repliconId) {
      void load(repliconId);
    },
    loaded: (id) => done.has(id),
    ensure: load,
    ensureAll: () => Promise.all(replicons.map((r) => load(r.id))).then(() => {}),
  };
}
