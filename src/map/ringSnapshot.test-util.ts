// 環の配置と視点の数の基準(体の形の型 段階 (1)。docs/BODY_SHAPES_PLAN.md 8章)。
// 実際の strains.json で、一覧の配置・株の視点・遺伝子の視点などの数を1つの JSON にまとめる。
// src/map/fixtures/ring-baseline.json は、環をトラックで扱う作りに直す前のコードで書き出したもの。
// src/map/ringBaseline.test.ts が、今のコードの値と完全に同じかを確かめる(意図しない変化の検出)。
// 書き出し(意図して見た目を変えるときだけ): RING_BASELINE_WRITE=1 npx vitest run src/map/ringBaseline.test.ts

import strainsJson from "../../data/strains.json";
import { ringsBounds, viewForGene, viewForGroup, viewForHits, viewForStrain } from "../focus/viewFor";
import { layoutList } from "../model/layout";
import { parseStrains } from "../model/load";
import { bpPerPx, ringBpPerPx } from "./scaleBar";
import { ringOnScreen, visibleAngleRange } from "./semantic";
import type { Position } from "../model/types";

const VIEWPORTS = [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
  { width: 320, height: 568 },
];

/** 環の長さに対する割合で決めた遺伝子の位置(原点をまたぐものを含む) */
function positions(length: number): Position[] {
  const at = (f: number, len: number, strand: "+" | "-"): Position => {
    const start = Math.floor(f * length) + 1;
    const end = ((start - 1 + len - 1) % length) + 1;
    return { start, end, strand };
  };
  return [at(0.001, 1200, "+"), at(0.25, 3000, "-"), at(0.5, 450, "+"), at(0.83, 9000, "-"), at(0.9995, 6000, "+")];
}

export function ringSnapshot() {
  const strains = parseStrains(strainsJson);
  const lists = [5, 3].map((perRow) => {
    const list = layoutList(strains, perRow);
    return {
      perRow,
      bacteria: list.map((b) => ({
        strainId: b.strainId,
        body: b.body,
        scale: b.scale,
        rings: b.rings.map((r) => ({ id: r.repliconId, cx: r.cx, cy: r.cy, r: r.r })),
      })),
    };
  });
  const list = layoutList(strains, 5).filter((b) => b.available);
  const views = VIEWPORTS.map((vp) => ({
    viewport: vp,
    strains: list.map((b) => {
      const strainCam = viewForStrain(b, vp);
      return {
        strainId: b.strainId,
        bounds: ringsBounds(b.rings),
        strain: strainCam,
        rings: b.rings
          .filter((r) => r.present && r.length !== null)
          .map((r) => {
            const ring = { ...r, length: r.length! };
            const ps = positions(ring.length);
            const rPx = r.r * strainCam.k;
            const c = { x: strainCam.x + r.cx * strainCam.k, y: strainCam.y + r.cy * strainCam.k };
            const geneCams = ps.map((p) => viewForGene(ring, p, vp));
            return {
              id: r.repliconId,
              bpPerPx: bpPerPx(ring.length, rPx),
              ringBpPerPx: ringBpPerPx(ring, rPx),
              onScreen: ringOnScreen(c, rPx, vp),
              genes: geneCams,
              // 遺伝子の視点で、画面に入る環の角度の範囲
              visible: geneCams.map((g) =>
                visibleAngleRange({ x: g.x + r.cx * g.k, y: g.y + r.cy * g.k }, r.r * g.k, vp, 300),
              ),
              group: viewForGroup(ring, ps.slice(1, 3), vp),
              hits: viewForHits(ring, ps.slice(0, 2), vp),
            };
          }),
      };
    }),
  }));
  return { lists, views };
}
