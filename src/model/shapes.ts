// 体の形の型の表(Q-32 段階 (1)。docs/DESIGN.md 2.6・docs/BODY_SHAPES_PLAN.md 4.2・8章)。
// 型ごとに、体の幅・環の置き方・飾りを1行で持つ。段階 (1) の行は rod と coccus(どちらも円の環。今までと同じ数)。
// vibrio・spiral は段階 (2) で足す。

import bacdiveTable from "../../data/bacdive-cell-shapes.json";
import type { CellShape } from "./types";

/** 体を描いた画面の上の箱(飾りに渡す) */
export interface BodyBoxPx {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** 環の置き方: circle = 円(今まで)、body = 体に沿う閉曲線(段階 (2) の弧菌) */
export type RingMode = "circle" | "body";

export interface ShapeType {
  /** 一覧の体の幅(高さは全株で LIST_LAYOUT.bodyHeight) */
  bodyWidth: number;
  ringMode: RingMode;
  /** 環の配置を体に収める決まり: box = 角の丸みを除いた内側の箱(カプセル)、inscribed = 円に内接する長方形 */
  innerFit: "box" | "inscribed";
  /**
   * 体を塗ったあと・環を描く前に呼ぶ飾り(Q-32 D4: らせんのねじれの線は描かない(A)ので、今はどの型も何もしない)。
   * 軽い縞(C)を試すときは、ここに足す
   */
  bodyDecor: (ctx: CanvasRenderingContext2D, body: BodyBoxPx) => void;
}

const noDecor = (): void => {};

/** 一覧の体の寸法(layout.ts の LIST_LAYOUT と同じ数。循環を避けてここに置く) */
export const BODY_SIZE = { rodWidth: 300, height: 180 } as const;

export const SHAPE_TYPES: Record<CellShape, ShapeType> = {
  rod: { bodyWidth: BODY_SIZE.rodWidth, ringMode: "circle", innerFit: "box", bodyDecor: noDecor },
  coccus: { bodyWidth: BODY_SIZE.height, ringMode: "circle", innerFit: "inscribed", bodyDecor: noDecor },
};

export function shapeType(shape: CellShape): ShapeType {
  return SHAPE_TYPES[shape];
}

/**
 * BacDive の cell shape の語と型の対応(Q-32、2026-12-08 ユーザー決定。SPEC.md 7章)。表は data/bacdive-cell-shapes.json
 * (npm run check-shapes と同じ表)。oval-shaped → coccus は暫定。vibrio・spiral は BacDive の語からは決めない
 */
export const BACDIVE_SHAPE_TERMS: Readonly<Record<string, CellShape>> = bacdiveTable.terms as Record<string, CellShape>;

/** BacDive の語 → 型。表にない語は null(check-shapes が未知の語として警告する) */
export function shapeFromBacdive(term: string): CellShape | null {
  return BACDIVE_SHAPE_TERMS[term] ?? null;
}
