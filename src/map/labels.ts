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

/** ラベルの向き: 法線の関数がなければ(円)位置そのもの */
function orient(a: number, normalAngle: ((a: number) => number) | undefined): number {
  return normalAngle ? normalAngle(a) : a;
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
 * @param radiusPx ラベルを置く円の半径(円でない環は、ラベルを置く線の1ラジアンあたりの px)
 * @param normalAngle 位置 → ラベルの向き(外向きの法線の角度)。円は位置そのもの(省略時)
 * @returns 同じ順のラベルの角度([0, 2π))
 */
export function layoutLabelAngles(
  angles: number[],
  boxes: LabelBox[],
  radiusPx: number,
  normalAngle?: (a: number) => number,
): number[] {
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
      (_, i) => requiredGapPx(bx[i]!, bx[i + 1]!, orient((p[i]! + p[i + 1]!) / 2, normalAngle)) / radiusPx,
    );
    const total = d.reduce((s, x) => s + x, 0);
    // 一周に収まらないほど多いときは、間隔を縮める(重なりは残る。P4 で調整)
    const wrapGap = requiredGapPx(bx[n - 1]!, bx[0]!, orient(p[n - 1]!, normalAngle)) / radiusPx;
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

// ---- 第2段: 画面の上でまとめて置く(DESIGN.md 4.4、P4 タスクB) ----

/** 画面座標の矩形 */
export interface ScreenBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * ラベルが重なってはいけないもの。rect は矩形(画面の部品・注記の文字など)、
 * ring は中心 (cx, cy) の円環 r0〜r1(r0 = 0 なら円盤。環の線・プラスミドの環)。
 * ui は画面の部品(地図の上に重なるボタンなど)。引き出し線は部品の下に隠れるだけなので、線の判定には使わない
 */
export type Obstacle =
  | ({ kind: "rect"; ui?: boolean } & ScreenBox)
  | { kind: "ring"; cx: number; cy: number; r0: number; r1: number }
  | BandObstacle;

/**
 * 円でない環(体に沿う閉曲線。段階 (2) から)の帯。outer と inner は閉じた点の列(画面座標)で、
 * 帯は outer の内側かつ inner の外側(inner が null なら outer の内側の全部)。src/map/track.ts の PathTrack.obstacle
 */
export interface BandObstacle {
  kind: "band";
  outer: readonly ScreenPoint[];
  inner: readonly ScreenPoint[] | null;
}

/** 候補の置き方の1つ(箱と、それを選んだときに描くための値) */
export interface Placement<T> {
  box: ScreenBox;
  value: T;
  /**
   * 試す段(0 から。省略は 0)。同じ大事さの候補は、まず全員が段 0 の置き方だけで場所を取り、
   * 残った候補が段 1、段 2 … と進む(元の位置に置けるラベルが、外へ離したラベルに場所を取られないように)
   */
  tier?: number;
  /**
   * この置き方の引き出し線がラベルに届く点。候補の elbow からここまでの線分が、矩形の障害物(画面の部品を除く)・
   * 先に置いた箱を横切る置き方は採らない。先に置いた線を、あとから置く箱が横切る形も採らない(2026-12-08。SPEC.md 4章)
   */
  anchor?: ScreenPoint;
}

export interface LabelCandidateBase<T> {
  /**
   * 引き出し線の折れ目(置き方によらない)。置き方の anchor とで線分を作る。
   * 目盛りから折れ目までの短い線は環の帯の中で、ラベルが入らないので判定しない
   */
  elbow?: ScreenPoint;
  /** 大事さ(大きいほど先に場所を取る) */
  priority: number;
  /** 同じ大事さでの順番(小さいほど先) */
  order: number;
  /** 試す順の置き方。最初に重ならなかったものを採る */
  options: Placement<T>[];
  /** どれも置けないときも出すか(注目中・ヒットなど)。出すときは fallback の決まりで */
  must: boolean;
  /**
   * must の候補が置けなかったときの出し方。"force"(既定): options[0] で、何に重なっても出す(注目中など)。
   * "clear": 画面の中に入り、矩形の障害物(画面の部品・注記の文字)にかからない最初の置き方で出す
   * (ほかのラベル・環の線とは重なってよい)。それもなければ出さない(ヒット。P5-1b の確認で変更)
   */
  fallback?: "force" | "clear";
  /**
   * 引き出し線の始まり(目盛りの外。折れ目の手前)。noLineCross のときだけ使う
   */
  leaderStart?: ScreenPoint;
  /**
   * 体に沿う環のラベル(段階 (2)。円の環の候補には付けない(今の置き方を変えない))。次の置き方も採らない:
   * 引き出し線の全体(始まり → 折れ目 → ラベル)が、先に置いた引き出し線と交わる・先に置いた箱を横切る、
   * 先に置いた引き出し線の全体が箱を横切る。どれも置けないときは、ヒット(fallback "clear")でも重ねて出さない
   * (読み上げ用の一覧にだけ残す。注目中など "force" は今までどおり出す)
   */
  noLineCross?: boolean;
}

/** ラベルを画面の端から離す分(px) */
export const SCREEN_EDGE_PX = 8;

export interface ScreenPoint {
  x: number;
  y: number;
}

/** 線分を矩形の内側へ縮めた分(端が箱の縁に触れるだけは横切りに数えない) */
const SEGMENT_INSET_PX = 1;

/** 線分 p→q が矩形を横切るか(矩形を SEGMENT_INSET_PX 縮めて、Liang–Barsky で切り取る) */
export function segmentHitsBox(p: ScreenPoint, q: ScreenPoint, b: ScreenBox): boolean {
  const x0 = b.x + SEGMENT_INSET_PX;
  const x1 = b.x + b.width - SEGMENT_INSET_PX;
  const y0 = b.y + SEGMENT_INSET_PX;
  const y1 = b.y + b.height - SEGMENT_INSET_PX;
  if (x0 >= x1 || y0 >= y1) return false;
  // 線分を囲む箱と重ならなければ横切らない(多くはここで終わる)
  if (Math.max(p.x, q.x) <= x0 || Math.min(p.x, q.x) >= x1 || Math.max(p.y, q.y) <= y0 || Math.min(p.y, q.y) >= y1)
    return false;
  const dx = q.x - p.x;
  const dy = q.y - p.y;
  let t0 = 0;
  let t1 = 1;
  for (const [pk, qk] of [
    [-dx, p.x - x0],
    [dx, x1 - p.x],
    [-dy, p.y - y0],
    [dy, y1 - p.y],
  ] as const) {
    if (pk === 0) {
      if (qk < 0) return false;
      continue;
    }
    const r = qk / pk;
    if (pk < 0) t0 = Math.max(t0, r);
    else t1 = Math.min(t1, r);
    if (t0 > t1) return false;
  }
  return true;
}

const boxesOverlap = (a: ScreenBox, b: ScreenBox) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** 矩形と円環が重なるか: 中心から矩形までの最小の距離 ≤ r1 かつ 最大の距離 ≥ r0 */
export function boxHitsRing(b: ScreenBox, o: { cx: number; cy: number; r0: number; r1: number }): boolean {
  const nx = Math.max(b.x, Math.min(o.cx, b.x + b.width)) - o.cx;
  const ny = Math.max(b.y, Math.min(o.cy, b.y + b.height)) - o.cy;
  if (nx * nx + ny * ny > o.r1 * o.r1) return false;
  if (o.r0 <= 0) return true;
  const fx = Math.max(Math.abs(b.x - o.cx), Math.abs(b.x + b.width - o.cx));
  const fy = Math.max(Math.abs(b.y - o.cy), Math.abs(b.y + b.height - o.cy));
  return fx * fx + fy * fy >= o.r0 * o.r0;
}

/** 点が閉じた点の列の内側か(偶奇の規則) */
export function pointInPolygon(p: ScreenPoint, poly: readonly ScreenPoint[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** 帯の縁の点の列を CHUNK 辺ずつに分けた、ひとまとまりごとの囲む箱(minX, minY, maxX, maxY の順) */
const CHUNK = 16;
const chunkBoxes = new WeakMap<readonly ScreenPoint[], Float64Array>();
function chunksOf(poly: readonly ScreenPoint[]): Float64Array {
  let out = chunkBoxes.get(poly);
  if (out) return out;
  const n = poly.length;
  const m = Math.ceil(n / CHUNK);
  out = new Float64Array(m * 4);
  for (let c = 0; c < m; c++) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    // 辺 i は点 i → 点 i+1(最後は最初の点へ戻る)
    for (let i = c * CHUNK; i <= Math.min(n, (c + 1) * CHUNK); i++) {
      const p = poly[i % n]!;
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    out[c * 4] = minX;
    out[c * 4 + 1] = minY;
    out[c * 4 + 2] = maxX;
    out[c * 4 + 3] = maxY;
  }
  chunkBoxes.set(poly, out);
  return out;
}

/** 閉じた点の列の辺が、矩形を横切るか(箱にかからないまとまりを飛ばす。帯の縁は 1,440 点あるので) */
function polygonCrossesBoxFast(poly: readonly ScreenPoint[], b: ScreenBox): boolean {
  const ch = chunksOf(poly);
  const n = poly.length;
  for (let c = 0; c * 4 < ch.length; c++) {
    if (ch[c * 4]! > b.x + b.width || ch[c * 4 + 2]! < b.x || ch[c * 4 + 1]! > b.y + b.height || ch[c * 4 + 3]! < b.y)
      continue;
    const end = Math.min(n, (c + 1) * CHUNK);
    for (let i = c * CHUNK; i < end; i++) if (segmentHitsBox(poly[i]!, poly[(i + 1) % n]!, b)) return true;
  }
  return false;
}

/** pointInPolygon と同じ答え(右へ伸ばした半直線と交わりうるまとまりだけ見る) */
function pointInPolygonFast(p: ScreenPoint, poly: readonly ScreenPoint[]): boolean {
  const ch = chunksOf(poly);
  const n = poly.length;
  let inside = false;
  for (let c = 0; c * 4 < ch.length; c++) {
    if (ch[c * 4 + 1]! > p.y || ch[c * 4 + 3]! < p.y || ch[c * 4 + 2]! < p.x) continue;
    const end = Math.min(n, (c + 1) * CHUNK);
    for (let i = c * CHUNK; i < end; i++) {
      const a = poly[i]!;
      const q = poly[(i + 1) % n]!;
      if (a.y > p.y !== q.y > p.y && p.x < ((q.x - a.x) * (p.y - a.y)) / (q.y - a.y) + a.x) inside = !inside;
    }
  }
  return inside;
}

/** 矩形と帯が重なるか: 帯の縁が矩形を横切るか、矩形の中心が帯の中にあるか */
export function boxHitsBand(b: ScreenBox, o: BandObstacle): boolean {
  if (polygonCrossesBoxFast(o.outer, b) || (o.inner && polygonCrossesBoxFast(o.inner, b))) return true;
  const c = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  return pointInPolygonFast(c, o.outer) && !(o.inner && pointInPolygonFast(c, o.inner));
}

/** 2つの線分が交わるか(端が触れるだけ・重なって並ぶだけは数えない) */
export function segmentsCross(p1: ScreenPoint, p2: ScreenPoint, q1: ScreenPoint, q2: ScreenPoint): boolean {
  const cross = (a: ScreenPoint, b: ScreenPoint, c: ScreenPoint) =>
    (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const d1 = cross(q1, q2, p1);
  const d2 = cross(q1, q2, p2);
  const d3 = cross(p1, p2, q1);
  const d4 = cross(p1, p2, q2);
  const eps = 1e-9;
  return ((d1 > eps && d2 < -eps) || (d1 < -eps && d2 > eps)) && ((d3 > eps && d4 < -eps) || (d3 < -eps && d4 > eps));
}

/** 折れ線が箱を横切るか(segmentHitsBox と同じく、縁に触れるだけは数えない) */
export function polylineHitsBox(line: readonly ScreenPoint[], b: ScreenBox): boolean {
  for (let i = 1; i < line.length; i++) if (segmentHitsBox(line[i - 1]!, line[i]!, b)) return true;
  return false;
}

/** 2つの折れ線が交わるか */
export function polylinesCross(a: readonly ScreenPoint[], b: readonly ScreenPoint[]): boolean {
  for (let i = 1; i < a.length; i++)
    for (let j = 1; j < b.length; j++) if (segmentsCross(a[i - 1]!, a[i]!, b[j - 1]!, b[j]!)) return true;
  return false;
}

export function boxHitsObstacle(b: ScreenBox, o: Obstacle): boolean {
  if (o.kind === "rect") return boxesOverlap(b, o);
  if (o.kind === "ring") return boxHitsRing(b, o);
  return boxHitsBand(b, o);
}

/**
 * 大事な順に1つずつ場所を取る(貪欲法)。各候補は options を順に試し、画面の中(左右は端から
 * SCREEN_EDGE_PX)に入り、障害物にも先に置いたラベルにも重ならない最初の置き方を採る。
 * どれも置けなければ、must の候補は options[0] で(重なっても)出し、それ以外は出さない(null)。
 * @returns 候補と同じ順の、採った置き方(出さないものは null)
 */
export function resolveLabels<T>(
  candidates: readonly LabelCandidateBase<T>[],
  obstacles: readonly Obstacle[],
  viewport: { width: number; height: number },
): (Placement<T> | null)[] {
  const order = candidates.map((_, i) => i);
  order.sort((a, b) => {
    const p = candidates[b]!.priority - candidates[a]!.priority;
    return p !== 0 ? p : candidates[a]!.order - candidates[b]!.order;
  });
  const placed: ScreenBox[] = [];
  /** 置いたラベルの引き出し線(折れ目 → ラベル) */
  const placedLines: { p: ScreenPoint; q: ScreenPoint }[] = [];
  const out: (Placement<T> | null)[] = candidates.map(() => null);
  const rects = obstacles.filter((o): o is Obstacle & { kind: "rect" } => o.kind === "rect");
  /** 線の判定に使う矩形(注記の文字など。画面の部品は、線がその下に隠れるだけなので除く) */
  const lineRects = rects.filter((r) => !r.ui);
  /** 線が、矩形の障害物を横切らない */
  const linesClear = (c: LabelCandidateBase<T>, opt: Placement<T>) =>
    !c.elbow || !opt.anchor || !lineRects.some((r) => segmentHitsBox(c.elbow!, opt.anchor!, r));
  /** 置いたラベルの引き出し線の全体(始まり → 折れ目 → ラベル。noLineCross の判定だけに使う) */
  const placedLeaders: ScreenPoint[][] = [];
  const leaderOf = (c: LabelCandidateBase<T>, opt: Placement<T>): ScreenPoint[] =>
    c.elbow && opt.anchor ? [...(c.leaderStart ? [c.leaderStart] : []), c.elbow, opt.anchor] : [];
  const place = (c: LabelCandidateBase<T>, opt: Placement<T>) => {
    placed.push(opt.box);
    if (c.elbow && opt.anchor) placedLines.push({ p: c.elbow, q: opt.anchor });
    const leader = leaderOf(c, opt);
    if (leader.length > 1) placedLeaders.push(leader);
  };
  const leadersClear = (c: LabelCandidateBase<T>, opt: Placement<T>) => {
    if (!c.noLineCross) return true;
    const leader = leaderOf(c, opt);
    if (placedLeaders.some((l) => polylineHitsBox(l, opt.box))) return false;
    if (leader.length < 2) return true;
    return !placedLeaders.some((l) => polylinesCross(leader, l)) && !placed.some((b) => polylineHitsBox(leader, b));
  };
  const inside = (b: ScreenBox) =>
    b.x >= SCREEN_EDGE_PX &&
    b.x + b.width <= viewport.width - SCREEN_EDGE_PX &&
    b.y >= 0 &&
    b.y + b.height <= viewport.height;
  /** 箱だけの判定(画面の中、障害物・置いた箱に重ならない) */
  const boxFits = (opt: Placement<T>) =>
    inside(opt.box) &&
    !obstacles.some((o) => boxHitsObstacle(opt.box, o)) &&
    !placed.some((p) => boxesOverlap(opt.box, p));
  const fits = (c: LabelCandidateBase<T>, opt: Placement<T>) =>
    boxFits(opt) &&
    linesClear(c, opt) &&
    !(c.elbow && opt.anchor && placed.some((b) => segmentHitsBox(c.elbow!, opt.anchor!, b))) &&
    !placedLines.some((l) => segmentHitsBox(l.p, l.q, opt.box)) &&
    leadersClear(c, opt);
  // 大事さごとに、段 0 から順に場所を取る
  for (let start = 0; start < order.length;) {
    let end = start;
    while (end < order.length && candidates[order[end]!]!.priority === candidates[order[start]!]!.priority) end++;
    const level = order.slice(start, end);
    const maxTier = Math.max(0, ...level.flatMap((i) => candidates[i]!.options.map((o) => o.tier ?? 0)));
    for (let tier = 0; tier <= maxTier; tier++) {
      for (const i of level) {
        if (out[i]) continue;
        const c = candidates[i]!;
        const ok = c.options.find((opt) => (opt.tier ?? 0) === tier && fits(c, opt));
        if (!ok) continue;
        out[i] = ok;
        place(c, ok);
      }
    }
    // どれも置けなかった大事な候補は、重なっても出す("clear" は画面の外・部品・注記の文字にかからない形だけ)
    for (const i of level) {
      const c = candidates[i]!;
      // 体に沿う環のヒット("clear")は、重ねて出さない(注目中など "force" は今までどおり必ず出す)
      if (out[i] || !c.must || !c.options[0] || (c.noLineCross && c.fallback === "clear")) continue;
      const opt =
        c.fallback === "clear"
          ? c.options.find((o) => inside(o.box) && !rects.some((ob) => boxHitsObstacle(o.box, ob)) && linesClear(c, o))
          : // 必ず出す(注目中など): 線の条件だけを外して置ける所があればそこへ。なければ最初の置き方で重ねて出す
            (c.options.find(boxFits) ?? c.options[0]);
      if (!opt) continue;
      out[i] = opt;
      place(c, opt);
    }
    start = end;
  }
  return out;
}
