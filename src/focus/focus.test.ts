import { describe, expect, it } from "vitest";
import { fictionalData, FICT, PLACEHOLDER, realData, realWithPlaceholder, SYN } from "../model/fixtures.test-util";
import type { Strain } from "../model/types";
import { adjacentStrain, focusKey, focusToQuery, LIST, parentFocus, queryToFocus } from "./focus";

const MG = "ecoli-k12-mg1655";
const { strains, store } = realData();
const ctx = { strains, genes: store };
const lacZ = store.findByLocusTag("b0344")!;

describe("URL のクエリ → 注目点(SPEC.md 4章)", () => {
  it("空なら一覧", () => {
    expect(queryToFocus("", ctx)).toEqual({ focus: LIST, geneNotFound: false });
  });

  it("株だけ", () => {
    expect(queryToFocus(`?strain=${MG}`, ctx).focus).toEqual({ kind: "strain", strainId: MG });
  });

  it("株と遺伝子(b番号)", () => {
    const r = queryToFocus(`?strain=${MG}&gene=b0344`, ctx);
    expect(r).toEqual({ focus: { kind: "gene", strainId: MG, geneId: lacZ.id }, geneNotFound: false });
  });

  it("遺伝子だけなら、株を遺伝子から決める", () => {
    expect(queryToFocus("?gene=b0344", ctx).focus).toEqual({ kind: "gene", strainId: MG, geneId: lacZ.id });
  });

  it("id でも指せる(訪問者の追加分の将来用)", () => {
    expect(queryToFocus(`?strain=${MG}&gene=${encodeURIComponent(lacZ.id)}`, ctx).focus).toMatchObject({
      kind: "gene",
      geneId: lacZ.id,
    });
  });

  it("見つからない遺伝子 → 株のレベルで知らせる", () => {
    expect(queryToFocus(`?strain=${MG}&gene=b9999`, ctx)).toEqual({
      focus: { kind: "strain", strainId: MG },
      geneNotFound: true,
    });
  });

  it("見つからない株・準備中の株 → 一覧", () => {
    expect(queryToFocus("?strain=nope&gene=b0344", ctx).focus).toEqual(LIST);
    expect(queryToFocus(`?strain=${PLACEHOLDER}`, { ...ctx, strains: realWithPlaceholder() }).focus).toEqual(LIST);
    expect(queryToFocus("?gene=b9999", ctx).focus).toEqual(LIST);
  });

  it("別の株の遺伝子は、見つからない扱い", () => {
    const { strain } = fictionalData();
    expect(queryToFocus(`?strain=${FICT}&gene=b0344`, { strains: [...strains, strain], genes: store })).toEqual({
      focus: { kind: "strain", strainId: FICT },
      geneNotFound: true,
    });
  });

  it("PCC 6803: Kazusa の番号で開ける。大文字や RefSeq の番号でも見つかり、URL は Kazusa の番号に直る(Q-18)", () => {
    const recD2 = store.findByLocusTag("sll7106")!;
    const want = { focus: { kind: "gene", strainId: SYN, geneId: recD2.id }, geneNotFound: false };
    for (const q of ["sll7106", "SLL7106", "SGL_RS00625", "sgl_rs00625"]) {
      const r = queryToFocus(`?strain=${SYN}&gene=${q}`, ctx);
      expect(r).toEqual(want);
      expect(focusToQuery(r.focus, ctx)).toBe(`?strain=${SYN}&gene=sll7106`);
    }
  });

  it("遺伝子は指定した株の中だけで探す(別の株の番号は見つからない)", () => {
    expect(queryToFocus(`?strain=${SYN}&gene=b0344`, ctx)).toEqual({
      focus: { kind: "strain", strainId: SYN },
      geneNotFound: true,
    });
    expect(queryToFocus(`?strain=${MG}&gene=slr0417`, ctx).geneNotFound).toBe(true);
    // 株を指定しなければ、遺伝子から株を決める
    expect(queryToFocus("?gene=slr0417", ctx).focus).toMatchObject({ kind: "gene", strainId: SYN });
  });

  it("余計なパラメータは無視する", () => {
    expect(queryToFocus(`?strain=${MG}&utm=x`, ctx).focus).toEqual({ kind: "strain", strainId: MG });
  });
});

describe("注目点 → URL のクエリ", () => {
  it("一覧・株・遺伝子", () => {
    expect(focusToQuery(LIST, ctx)).toBe("");
    expect(focusToQuery({ kind: "strain", strainId: MG }, ctx)).toBe(`?strain=${MG}`);
    expect(focusToQuery({ kind: "gene", strainId: MG, geneId: lacZ.id }, ctx)).toBe(`?strain=${MG}&gene=b0344`);
  });

  it("行って戻ると同じ注目点", () => {
    for (const g of store.all("ecoli-k12-mg1655:chr")) {
      const f = { kind: "gene", strainId: MG, geneId: g.id } as const;
      expect(queryToFocus(focusToQuery(f, ctx), ctx).focus).toEqual(f);
    }
    for (const s of strains.find((x) => x.id === SYN)!.replicons) {
      for (const g of store.all(s.id)) {
        const f = { kind: "gene", strainId: SYN, geneId: g.id } as const;
        expect(queryToFocus(focusToQuery(f, ctx), ctx).focus).toEqual(f);
      }
    }
  });
});

describe("親(「戻る」の行き先)と印", () => {
  it("遺伝子 → 株 → 一覧", () => {
    const g = { kind: "gene", strainId: MG, geneId: lacZ.id } as const;
    expect(parentFocus(g)).toEqual({ kind: "strain", strainId: MG });
    expect(parentFocus(parentFocus(g))).toEqual(LIST);
    expect(parentFocus(LIST)).toEqual(LIST);
  });

  it("focusKey", () => {
    expect(focusKey(LIST)).toBe("list");
    expect(focusKey({ kind: "strain", strainId: MG })).toBe(`strain:${MG}`);
    expect(focusKey({ kind: "gene", strainId: MG, geneId: "x" })).toBe("gene:x");
  });
});

describe("隣の菌(Q-14)", () => {
  const ids = (list: Strain[], id: string) => [
    adjacentStrain(id, list, -1)?.id ?? null,
    adjacentStrain(id, list, 1)?.id ?? null,
  ];

  it("一覧の並びの隣。端では止まり、準備中の枠には移らない", () => {
    expect(ids(strains, MG)).toEqual([null, SYN]);
    expect(ids(strains, SYN)).toEqual([MG, "bsubtilis-168"]);
    expect(ids(strains, "bsubtilis-168")).toEqual([SYN, "saureus-nctc8325"]);
    expect(ids(strains, "saureus-nctc8325")).toEqual(["bsubtilis-168", "synechococcus-pcc7942"]);
    expect(ids(strains, "synechococcus-pcc7942")).toEqual(["saureus-nctc8325", null]);
    // 最後の株の後ろに準備中の枠があっても、そこへは移らない
    expect(ids(realWithPlaceholder(), "synechococcus-pcc7942")).toEqual(["saureus-nctc8325", null]);
  });

  it("並びは displayOrder で決め、途中の準備中の枠は飛ばす", () => {
    const s = (id: string, displayOrder: number, available = true) =>
      ({ ...strains[0]!, id, displayOrder, available }) satisfies Strain;
    const list = [s("c", 4), s("a", 1), s("wait", 2, false), s("b", 3)];
    expect(ids(list, "a")).toEqual([null, "b"]);
    expect(ids(list, "b")).toEqual(["a", "c"]);
    expect(ids(list, "c")).toEqual(["b", null]);
  });

  it("知らない株・準備中の株からは、どこへも移らない", () => {
    expect(ids(strains, "nope")).toEqual([null, null]);
    expect(ids(realWithPlaceholder(), PLACEHOLDER)).toEqual([null, null]);
  });
});
