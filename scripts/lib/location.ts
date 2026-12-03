// GenBank の位置の書き方を、DESIGN.md 2.4 の座標系(1始まり、両端を含む)に変換する。

export type Strand = "+" | "-";

export interface Segment {
  start: number;
  end: number;
}

export interface Position {
  start: number;
  end: number;
  strand: Strand;
  /** join/order で区切られていて、原点をまたぐだけではない場合の区切り(ゲノム上の向きの順) */
  segments?: Segment[];
  /** `<` や `>` が付いていて、端が不完全な場合 */
  partial?: boolean;
}

interface Interval {
  start: number;
  end: number;
  strand: Strand;
  partial: boolean;
}

export class LocationError extends Error {}

/**
 * GenBank の位置の文字列を変換する。
 * 対応: `a..b`、`n`、`a^b`、`<a..>b`、`complement(...)`、`join(...)`、`order(...)`(入れ子も可)。
 * 別の配列を指す位置(`X00001.1:1..10`)には対応しない(LocationError)。
 */
export function parseLocation(text: string, length: number): Position {
  const src = text.replace(/\s+/g, "");
  const intervals = parseExpr(src, length);
  return toPosition(intervals, length, src);
}

function parseExpr(s: string, length: number): Interval[] {
  const wrapped = matchWrapper(s);
  if (wrapped) {
    const { name, inner } = wrapped;
    if (name === "complement") {
      return parseExpr(inner, length)
        .map((iv) => ({ ...iv, strand: flip(iv.strand) }))
        .reverse();
    }
    // join / order
    return splitTopLevel(inner).flatMap((part) => parseExpr(part, length));
  }
  return [parseSimple(s, length)];
}

function matchWrapper(s: string): { name: string; inner: string } | null {
  const m = /^(complement|join|order)\((.*)\)$/.exec(s);
  if (!m || !m[1] || m[2] === undefined) return null;
  // 先頭の括弧が末尾で閉じていることを確かめる(例: join(a)..join(b) のような形を除く)
  let depth = 0;
  const body = s.slice(m[1].length);
  for (let i = 0; i < body.length; i++) {
    if (body[i] === "(") depth++;
    else if (body[i] === ")") {
      depth--;
      if (depth === 0 && i !== body.length - 1) return null;
    }
  }
  return { name: m[1], inner: m[2] };
}

function splitTopLevel(s: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of s) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      parts.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  parts.push(cur);
  return parts.filter((p) => p.length > 0);
}

function parseSimple(s: string, length: number): Interval {
  if (s.includes(":")) {
    throw new LocationError(`別の配列を指す位置には対応していません: ${s}`);
  }
  let m = /^(<?)(\d+)\.\.(>?)(\d+)$/.exec(s);
  if (m) {
    const start = Number(m[2]);
    const end = Number(m[4]);
    return check({ start, end, strand: "+", partial: m[1] === "<" || m[3] === ">" }, length, s);
  }
  m = /^(\d+)\^(\d+)$/.exec(s);
  if (m) {
    // 塩基と塩基の間。前の塩基の位置を使う
    const p = Number(m[1]);
    return check({ start: p, end: p, strand: "+", partial: false }, length, s);
  }
  m = /^([<>]?)(\d+)$/.exec(s);
  if (m) {
    const p = Number(m[2]);
    return check({ start: p, end: p, strand: "+", partial: m[1] !== "" }, length, s);
  }
  throw new LocationError(`位置を読み取れません: ${s}`);
}

function check(iv: Interval, length: number, s: string): Interval {
  if (iv.start < 1 || iv.end < 1 || iv.start > length || iv.end > length) {
    throw new LocationError(`位置が配列の範囲外です(長さ ${length}): ${s}`);
  }
  if (iv.start > iv.end) {
    throw new LocationError(`区間の始まりが終わりより大きい: ${s}`);
  }
  return iv;
}

function flip(s: Strand): Strand {
  return s === "+" ? "-" : "+";
}

function toPosition(ivs: Interval[], length: number, src: string): Position {
  const first = ivs[0];
  if (!first) throw new LocationError(`空の位置: ${src}`);
  const strand = first.strand;
  if (ivs.some((iv) => iv.strand !== strand)) {
    throw new LocationError(`鎖の向きが混ざった位置には対応していません: ${src}`);
  }
  const partial = ivs.some((iv) => iv.partial);

  // ゲノム上の向き(座標が増える向き)に並べ直す。マイナス鎖は complement で逆順になっているため戻す。
  const genomic = strand === "+" ? ivs : [...ivs].reverse();

  // 原点をまたぐか: ゲノム上の向きに並べたとき、次の区間が前の区間の始まりより手前に戻る。
  // (読み枠のずれでは、次の区間が前の区間の終わりと少し重なるだけなので、始まりより手前には戻らない)
  let wrapIndex = -1;
  for (let i = 1; i < genomic.length; i++) {
    const prev = genomic[i - 1];
    const cur = genomic[i];
    if (prev && cur && cur.start < prev.start) {
      if (wrapIndex !== -1) {
        throw new LocationError(`原点を2回以上またぐ位置には対応していません: ${src}`);
      }
      wrapIndex = i;
    }
  }

  const segs: Segment[] = genomic.map(({ start, end }) => ({ start, end }));
  const pos: Position = {
    start: segs[0]!.start,
    end: segs[segs.length - 1]!.end,
    strand,
  };
  if (wrapIndex !== -1) {
    // 原点をまたぐ: start > end になる。前半が配列の末尾まで、後半が1から始まるなら、
    // 原点で切れているだけなので segments は付けない。
    const before = segs[wrapIndex - 1]!;
    const after = segs[wrapIndex]!;
    const onlyOriginSplit = segs.length === 2 && before.end === length && after.start === 1;
    if (!onlyOriginSplit) pos.segments = segs;
  } else if (segs.length > 1) {
    pos.segments = segs;
  }
  if (partial) pos.partial = true;
  return pos;
}

/** 遺伝子の長さ(DESIGN.md 2.4)。原点をまたぐ場合も正しく数える */
export function spanLength(pos: Pick<Position, "start" | "end">, length: number): number {
  return pos.start <= pos.end ? pos.end - pos.start + 1 : length - pos.start + 1 + pos.end;
}
