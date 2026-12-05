// 引いたときの注目点(Q-20 案B。SPEC.md 4章、DESIGN.md 4.3)。画面を使わない純粋な関数。
// 手で引いて境目を越えたら、注目点を親(遺伝子 → 株 → 一覧)へ戻す。寄ったときは進めない。

import { NEIGHBORS_SHOW_BP_PER_PX } from "../model/neighbors";
import { type Focus, parentFocus } from "./focus";

/** 見た目の段が切り替わる所から、さらにこの倍だけ引いたら戻す(少し引いただけでは戻らない遊び) */
export const ZOOM_OUT_SLACK = 1.5;

export interface ZoomOutMeasure {
  /** 今のカメラで、その遺伝子の環の 1px あたりの塩基数(環がなければ null) */
  geneBpPerPx: (geneId: string) => number | null;
  /** 今のカメラの倍率 ÷ その株の株の視点の倍率(株がなければ null) */
  strainRatio: (strainId: string) => number | null;
}

/** 1段だけ調べる: 境目を越えていれば親の注目点、越えていなければ null */
export function zoomOutStep(f: Focus, m: ZoomOutMeasure): Focus | null {
  if (f.kind === "gene") {
    const bp = m.geneBpPerPx(f.geneId);
    return bp !== null && bp > NEIGHBORS_SHOW_BP_PER_PX * ZOOM_OUT_SLACK ? parentFocus(f) : null;
  }
  if (f.kind === "strain") {
    const r = m.strainRatio(f.strainId);
    return r !== null && r < 1 / ZOOM_OUT_SLACK ? parentFocus(f) : null;
  }
  return null;
}

/** 何段戻るか(一度に大きく引いたら2段)。戻らなければ空 */
export function zoomOutPath(f: Focus, m: ZoomOutMeasure): Focus[] {
  const out: Focus[] = [];
  let cur = f;
  for (let next = zoomOutStep(cur, m); next; next = zoomOutStep(cur, m)) {
    out.push(next);
    cur = next;
  }
  return out;
}
