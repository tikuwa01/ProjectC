// L1 のラベルの配置(DESIGN.md 4.6.2): ゲノム上の順番を保ち、重ならない最小のずらし方で環の外側に並べる。
// 角度はすべて「0 が真上、時計回り」のラジアン。

import { normAngle } from "./semantic";

const TAU = Math.PI * 2;

/** グループ化の距離: 隣り合う目盛りの中心が、画面上でこれ以内なら1つにまとめる */
export const GROUP_GAP_PX = 8;
/** ラベルどうしのすき間(px) */
export const LABEL_PAD_PX = 4;

export interface Tick<T> {
  item: T;
  symbol: string;
  /** 目盛りの中心の角度 */
  angle: number;
}

export interface Group<T> {
  members: Tick<T>[];
  /** まとめた目盛りの真ん中の角度 */
  angle: number;
  text: string;
}

/**
 * グループの名前: 頭3文字がそろえば「lac ×3」、違えば「araB ほか2」。1つなら名前のまま。
 * prefixOk が false(タンパク質名の表示。F-06)なら、頭がそろっていても「<最初> ほか<n>」
 */
export function groupName(symbols: string[], prefixOk = true): string {
  if (symbols.length === 1) return symbols[0]!;
  if (!prefixOk) return `${symbols[0]} ほか${symbols.length - 1}`;
  const prefix = symbols[0]!.slice(0, 3);
  if (prefix.length === 3 && symbols.every((s) => s.slice(0, 3) === prefix)) return `${prefix} ×${symbols.length}`;
  return `${symbols[0]} ほか${symbols.length - 1}`;
}

/**
 * 隣り合う目盛り(角度の順)の中心が、半径 radiusPx の環の上で gapPx 以内なら1つにまとめる。
 * 一周の最後と最初(角度 0 をまたぐ所)も同じように扱う。
 */
export function groupTicks<T>(ticks: Tick<T>[], radiusPx: number, gapPx = GROUP_GAP_PX): Group<T>[] {
  if (ticks.length === 0) return [];
  const sorted = [...ticks].sort((a, b) => normAngle(a.angle) - normAngle(b.angle));
  const close = (a: number, b: number) => normAngle(b - a) * radiusPx <= gapPx;
  // まとまりの切れ目から始める(全部つながっていれば、どこからでもよい)
  let start = sorted.findIndex((t, i) => !close(sorted[(i + sorted.length - 1) % sorted.length]!.angle, t.angle));
  if (start < 0) start = 0;
  const ordered = [...sorted.slice(start), ...sorted.slice(0, start)];
  const groups: Tick<T>[][] = [];
  for (const t of ordered) {
    const cur = groups[groups.length - 1];
    if (cur && close(cur[cur.length - 1]!.angle, t.angle)) {
      cur.push(t);
    } else {
      groups.push([t]);
    }
  }
  return groups.map((members) => {
    const first = members[0]!.angle;
    const span = normAngle(members[members.length - 1]!.angle - first);
    return { members, angle: normAngle(first + span / 2), text: groupName(members.map((m) => m.symbol)) };
  });
}

export interface LabelBox {
  width: number;
  height: number;
}

/**
 * 隣どうしの最小の間隔(弧の長さ px)。円の上下では横に、左右では縦に並ぶので、
 * 横に幅の分か、縦に高さの分のどちらかが離れていれば重ならない。
 */
export function requiredGapPx(a: LabelBox, b: LabelBox, angle: number): number {
  // ラベルは左寄せ・右寄せで置くので、横は中心からではなく端から伸びる。広い方の幅を取る
  const w = Math.max(a.width, b.width);
  const h = (a.height + b.height) / 2;
  const s = Math.abs(Math.sin(angle));
  const c = Math.abs(Math.cos(angle));
  const byHeight = s > 1e-9 ? h / s : Infinity;
  const byWidth = c > 1e-9 ? w / c : Infinity;
  return Math.min(byHeight, byWidth) + LABEL_PAD_PX;
}

/** 単調(広義増加)回帰: 2乗誤差が最小で、順番が逆転しない値(Pool Adjacent Violators) */
export function isotonic(values: number[]): number[] {
  const blocks: { sum: number; n: number }[] = [];
  for (const v of values) {
    blocks.push({ sum: v, n: 1 });
    while (blocks.length > 1) {
      const b = blocks[blocks.length - 1]!;
      const a = blocks[blocks.length - 2]!;
      if (a.sum / a.n <= b.sum / b.n) break;
      blocks.splice(blocks.length - 2, 2, { sum: a.sum + b.sum, n: a.n + b.n });
    }
  }
  return blocks.flatMap((b) => Array<number>(b.n).fill(b.sum / b.n));
}

/**
 * ラベルの角度を決める。並び順を保ち、隣どうしが requiredGapPx 以上離れ、
 * もとの角度からのずれ(2乗の合計)が最小になる位置を返す。
 * @param angles もとの角度(角度の順に並んでいること)
 * @param radiusPx ラベルを置く円の半径
 * @returns 同じ順のラベルの角度([0, 2π))
 */
export function layoutLabelAngles(angles: number[], boxes: LabelBox[], radiusPx: number): number[] {
  const n = angles.length;
  if (n <= 1) return angles.map(normAngle);
  // 一周を、ラベルどうしが最も離れている所で切って、直線に並べ直す
  let cut = 0;
  let best = -1;
  for (let i = 0; i < n; i++) {
    const gap = normAngle(angles[(i + 1) % n]! - angles[i]!);
    if (gap > best) {
      best = gap;
      cut = (i + 1) % n;
    }
  }
  const order = Array.from({ length: n }, (_, i) => (cut + i) % n);
  const base = angles[order[0]!]!;
  const a = order.map((i) => base + normAngle(angles[i]! - base));
  const bx = order.map((i) => boxes[i]!);

  let p = a;
  for (let iter = 0; iter < 3; iter++) {
    // 間隔はラベルの今の位置の向きで決める
    const d = Array.from(
      { length: n - 1 },
      (_, i) => requiredGapPx(bx[i]!, bx[i + 1]!, (p[i]! + p[i + 1]!) / 2) / radiusPx,
    );
    const total = d.reduce((s, x) => s + x, 0);
    // 一周に収まらないほど多いときは、間隔を縮める(重なりは残る。P4 で調整)
    const wrapGap = requiredGapPx(bx[n - 1]!, bx[0]!, p[n - 1]!) / radiusPx;
    if (total + wrapGap > TAU) {
      const f = TAU / (total + wrapGap);
      for (let i = 0; i < d.length; i++) d[i]! *= f;
    }
    const offsets = [0];
    for (const x of d) offsets.push(offsets[offsets.length - 1]! + x);
    const q = isotonic(a.map((v, i) => v - offsets[i]!));
    p = q.map((v, i) => v + offsets[i]!);
  }
  const out = Array<number>(n);
  order.forEach((orig, k) => (out[orig] = normAngle(p[k]!)));
  return out;
}
