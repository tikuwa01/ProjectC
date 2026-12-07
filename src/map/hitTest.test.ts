import { describe, expect, it } from "vitest";
import { bacteriumAt, pointInCapsule } from "./hitTest";
import type { BacteriumLayout } from "../model/layout";

const body = { x: 0, y: 0, width: 300, height: 180 };

describe("pointInCapsule", () => {
  it("真ん中・まっすぐな辺の近く・丸い端の中は内側", () => {
    expect(pointInCapsule({ x: 150, y: 90 }, body)).toBe(true);
    expect(pointInCapsule({ x: 150, y: 1 }, body)).toBe(true);
    expect(pointInCapsule({ x: 2, y: 90 }, body)).toBe(true);
  });

  it("箱の角(丸みの外)と、箱の外は外側", () => {
    expect(pointInCapsule({ x: 5, y: 5 }, body)).toBe(false);
    expect(pointInCapsule({ x: 295, y: 175 }, body)).toBe(false);
    expect(pointInCapsule({ x: 150, y: -1 }, body)).toBe(false);
    expect(pointInCapsule({ x: 301, y: 90 }, body)).toBe(false);
  });
});

describe("bacteriumAt", () => {
  const list: BacteriumLayout[] = [
    { strainId: "a", available: true, body: { ...body, cornerRadius: 90, shape: "rod" }, rings: [], scale: 1 },
    { strainId: "b", available: false, body: { ...body, x: 400, cornerRadius: 90, shape: "rod" }, rings: [], scale: 0 },
  ];
  it("点が入っている細菌を返す。間なら undefined", () => {
    expect(bacteriumAt(list, { x: 150, y: 90 })?.strainId).toBe("a");
    expect(bacteriumAt(list, { x: 550, y: 90 })?.strainId).toBe("b");
    expect(bacteriumAt(list, { x: 350, y: 90 })).toBeUndefined();
  });
  it("球菌(幅と高さが同じ)は円: 外接する正方形の角は当たらない", () => {
    const coccus: BacteriumLayout[] = [
      {
        strainId: "c",
        available: true,
        body: { x: 0, y: 0, width: 180, height: 180, cornerRadius: 90, shape: "coccus" },
        rings: [],
        scale: 1,
      },
    ];
    expect(bacteriumAt(coccus, { x: 90, y: 90 })?.strainId).toBe("c");
    expect(bacteriumAt(coccus, { x: 90, y: 1 })?.strainId).toBe("c");
    expect(bacteriumAt(coccus, { x: 10, y: 10 })).toBeUndefined();
    expect(bacteriumAt(coccus, { x: 175, y: 170 })).toBeUndefined();
  });
});
