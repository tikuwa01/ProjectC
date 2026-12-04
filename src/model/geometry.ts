// 環の上の位置の計算(docs/DESIGN.md 2.4・4.6.5)。画面を使わない純粋な関数。
// 角度はラジアン。0 が真上(原点 = 座標1)、時計回りに増える。

export const TAU = Math.PI * 2;

interface Span {
  start: number;
  end: number;
}

/** bp の位置(1始まり)の始まりの角度: (pos - 1) / length × 2π */
export function bpToAngle(pos: number, length: number): number {
  return ((pos - 1) / length) * TAU;
}

/** キャンバスの向き(y が下向き)で、角度を円の上の点にする */
export function angleToPoint(cx: number, cy: number, r: number, angle: number): { x: number; y: number } {
  return { x: cx + r * Math.sin(angle), y: cy - r * Math.cos(angle) };
}

/** 原点(座標1)をまたぐか(start > end) */
export function wrapsOrigin(span: Span): boolean {
  return span.start > span.end;
}

/** 長さ(bp)。原点をまたぐ場合は (length - start + 1) + end */
export function spanLength(span: Span, length: number): number {
  return span.start <= span.end ? span.end - span.start + 1 : length - span.start + 1 + span.end;
}

export interface Arc {
  /** 始まりの角度(0 以上 2π 未満) */
  start: number;
  /** 終わりの角度。原点をまたぐときは 2π を超える(連続した弧として扱うため) */
  end: number;
  /** 弧の真ん中の角度(0 以上 2π 未満) */
  mid: number;
}

/** 遺伝子などの弧。start の塩基の始まりから、end の塩基の終わりまで */
export function spanArc(span: Span, length: number): Arc {
  const start = bpToAngle(span.start, length);
  const end = start + (spanLength(span, length) / length) * TAU;
  return { start, end, mid: ((start + end) / 2) % TAU };
}

/** 弧が画面上で何 px になるか(半径 radiusPx の環の上で) */
export function arcLengthPx(spanBp: number, length: number, radiusPx: number): number {
  return (spanBp / length) * TAU * radiusPx;
}

/** 環の上の区間を、原点をまたがない区間(1つか2つ)に分ける */
export function linearSegments(span: Span, length: number): Span[] {
  return span.start <= span.end
    ? [{ start: span.start, end: span.end }]
    : [
        { start: span.start, end: length },
        { start: 1, end: span.end },
      ];
}
