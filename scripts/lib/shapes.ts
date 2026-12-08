// 体の形の照合の確かめ(Q-32。npm run check-shapes)。通信しない。
// 対応表は data/bacdive-cell-shapes.json(アプリの src/model/shapes.ts と同じ表)。

export interface ShapeTable {
  terms: Record<string, string>;
  provisional?: string[];
}

export interface StrainShapeInput {
  id: string;
  appearance?: { shape?: string; shapeCheck?: string; bacdiveCellShape?: unknown } | null;
}

/** 株ごとの警告(なければ空)。未知の語と、語の型と shape の食い違いを知らせる */
export function shapeWarnings(strains: readonly StrainShapeInput[], table: ShapeTable): string[] {
  const out: string[] = [];
  for (const s of strains) {
    const a = s.appearance;
    if (!a) continue;
    const terms = a.bacdiveCellShape;
    if (terms === undefined) continue;
    if (!Array.isArray(terms)) {
      out.push(`${s.id}: bacdiveCellShape が配列でない`);
      continue;
    }
    for (const t of terms) {
      const shape = typeof t === "string" ? table.terms[t] : undefined;
      if (shape === undefined) {
        out.push(`${s.id}: 未知の語「${String(t)}」(data/bacdive-cell-shapes.json の表にない。型を決めて表に足す)`);
      } else if (a.shape !== undefined && shape !== a.shape) {
        out.push(`${s.id}: 語「${t}」は ${shape} だが、shape は ${a.shape}(文献で決めたなら shapeSource に理由を書く)`);
      }
    }
  }
  return out;
}

/** 株ごとの1行の要約(BacDive の語と、その型) */
export function shapeSummary(strains: readonly StrainShapeInput[], table: ShapeTable): string[] {
  return strains.map((s) => {
    const a = s.appearance;
    if (!a) return `${s.id}: appearance なし`;
    const terms = a.bacdiveCellShape;
    const t = !Array.isArray(terms)
      ? "BacDive を見ていない(文献だけ)"
      : terms.length === 0
        ? "BacDive に記録なし"
        : terms
            .map(
              (x) =>
                `${String(x)} → ${table.terms[String(x)] ?? "?"}${table.provisional?.includes(String(x)) ? "(暫定)" : ""}`,
            )
            .join("、");
    return `${s.id}: shape ${a.shape ?? "?"}・${a.shapeCheck ?? "?"}・${t}`;
  });
}
