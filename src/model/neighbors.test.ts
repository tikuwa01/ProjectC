import { describe, expect, it, vi } from "vitest";
import { createGeneStore } from "./geneStore";
import { createNeighborLoader, neighborsUrl, parseNeighbors } from "./neighbors";
import type { DetailedGene, PresentReplicon } from "./types";

const chr: PresentReplicon = {
  id: "s:chr",
  kind: "chromosome",
  name: "染色体",
  length: 1000,
  circular: true,
  present: true,
  refSeqAccession: "NC_X",
};

const doc = (genes: unknown[], meta: Record<string, unknown> = {}) => ({
  meta: {
    accession: "NC_X",
    length: 1000,
    source: "x",
    fields: ["locusTag", "symbol", "start", "end", "strand"],
    note: "",
    ...meta,
  },
  genes,
});

const initial: DetailedGene = {
  id: "g1",
  repliconId: chr.id,
  symbol: "abcA",
  locusTag: "b0002",
  synonyms: [],
  position: { start: 100, end: 200, strand: "+" },
  origin: "initial",
  proteinName: null,
  alias: null,
  roleTags: [],
  description: null,
  uniprotId: null,
  uniprotCheck: "unchecked",
  positionCheck: null,
};

describe("parseNeighbors", () => {
  it("周辺の遺伝子にする。初期データと同じ b番号は除く", () => {
    const store = createGeneStore([chr]);
    store.add([initial]);
    const out = parseNeighbors(
      doc([
        ["b0001", "thrL", 10, 50, "+"],
        ["b0002", "abcA", 100, 200, "+"],
        ["b0003", "b0003", 990, 5, "-"],
      ]),
      chr,
      store,
    )!;
    expect(out.map((g) => g.id)).toEqual(["ncbi:b0001", "ncbi:b0003"]);
    expect(out[1]).toMatchObject({
      origin: "neighbor",
      repliconId: chr.id,
      position: { start: 990, end: 5, strand: "-" },
    });
  });

  it("形が違う・別の DNA 分子のファイル・範囲の外なら null", () => {
    const store = createGeneStore([chr]);
    expect(parseNeighbors(null, chr, store)).toBeNull();
    expect(parseNeighbors(doc([], { accession: "NC_Y" }), chr, store)).toBeNull();
    expect(parseNeighbors(doc([], { length: 999 }), chr, store)).toBeNull();
    expect(parseNeighbors(doc([["b1", "x", 1, 2, "?"]]), chr, store)).toBeNull();
    expect(parseNeighbors(doc([["b1", "x", 1, 2000, "+"]]), chr, store)).toBeNull();
    expect(parseNeighbors(doc([{ locusTag: "b1" }]), chr, store)).toBeNull();
  });
});

describe("parseNeighbors: 名前の出どころ(Q-30)", () => {
  const SIX = ["locusTag", "symbol", "start", "end", "strand", "symbolSource"];
  it("6つの形では、6つ目が uniprot の行だけ symbolSource を付ける(5つの行も混ざってよい)", () => {
    const out = parseNeighbors(
      doc(
        [
          ["SA1", "dnaA", 10, 20, "+", "uniprot"],
          ["SA2", "SA2", 30, 40, "-"],
        ],
        { fields: SIX },
      ),
      chr,
      createGeneStore([chr]),
    );
    expect(out?.map((g) => [g.locusTag, g.symbol, g.symbolSource])).toEqual([
      ["SA1", "dnaA", "uniprot"],
      ["SA2", "SA2", undefined],
    ]);
    expect(out?.[1]).not.toHaveProperty("symbolSource");
  });

  it("5つの形の fields で6つの行、6つ目が uniprot 以外なら null", () => {
    const store = createGeneStore([chr]);
    expect(parseNeighbors(doc([["SA1", "dnaA", 10, 20, "+", "uniprot"]]), chr, store)).toBeNull();
    expect(parseNeighbors(doc([["SA1", "dnaA", 10, 20, "+", "ncbi"]], { fields: SIX }), chr, store)).toBeNull();
  });
});

describe("createNeighborLoader", () => {
  it("1回だけ取りに行き、足したら知らせる", async () => {
    const store = createGeneStore([chr]);
    const fetch = vi.fn(async () => ({ ok: true, json: async () => doc([["b0001", "thrL", 10, 50, "+"]]) }));
    const onLoaded = vi.fn();
    const loader = createNeighborLoader([chr], store, { base: "/", fetch, onLoaded });
    loader.request(chr.id);
    loader.request(chr.id);
    await vi.waitFor(() => expect(onLoaded).toHaveBeenCalledTimes(1));
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith("/neighbors/NC_X.json");
    expect(loader.loaded(chr.id)).toBe(true);
    expect(store.findById("ncbi:b0001")?.origin).toBe("neighbor");
  });

  it("アクセッション番号のない DNA 分子は読みに行かない。読めなくてもエラーにしない", async () => {
    const fake = { ...chr, id: "f:chr", refSeqAccession: null };
    const store = createGeneStore([chr, fake]);
    const fetch = vi.fn(async () => {
      throw new Error("offline");
    });
    const loader = createNeighborLoader([chr, fake], store, { base: "/app", fetch, onLoaded: () => {} });
    loader.request(fake.id);
    expect(fetch).not.toHaveBeenCalled();
    loader.request(chr.id);
    await new Promise((r) => setTimeout(r, 0));
    expect(loader.loaded(chr.id)).toBe(false);
    expect(store.size()).toBe(0);
    expect(neighborsUrl("/app", "NC_X")).toBe("/app/neighbors/NC_X.json");
  });
});
