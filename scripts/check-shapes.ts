// 体の形の照合を確かめる(Q-32。SPEC.md 7章・docs/ADDING_STRAINS.md 1)。通信しない。
// 使い方: npm run check-shapes
// data/strains.json の appearance.bacdiveCellShape(BacDive の cell shape の語)を、data/bacdive-cell-shapes.json の
// 対応表で型に直し、表にない語(未知の語)と、語の型と shape の食い違いを警告する。警告だけで、終了コードは 0。

import { readFileSync } from "node:fs";
import { shapeSummary, shapeWarnings, type ShapeTable, type StrainShapeInput } from "./lib/shapes.js";

const table = JSON.parse(readFileSync("data/bacdive-cell-shapes.json", "utf8")) as ShapeTable;
const data = JSON.parse(readFileSync("data/strains.json", "utf8")) as { strains: StrainShapeInput[] };

for (const line of shapeSummary(data.strains, table)) console.log(line);
const warnings = shapeWarnings(data.strains, table);
if (warnings.length === 0) console.log("警告なし");
else for (const w of warnings) console.warn(`警告: ${w}`);
