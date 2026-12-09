// 環と細菌の配置(docs/DESIGN.md 2.6・4.1)。画面を使わない純粋な関数。
// 寸法は下の定数にまとめる。T3 以降に見た目で調整する。

import {
  closedLength,
  distanceToClosed,
  fitCenterline,
  lineHead,
  lineLength,
  loopAround,
  minRadius,
  pointAlong,
  type Pt,
  resampleClosed,
  startAtOrigin,
  tubeOutline,
  unitCenterline,
} from "./bodyShape";
import { BODY_SIZE, HALO, shapeType } from "./shapes";
import type { CellShape, Replicon, Strain } from "./types";
import { isPresent } from "./types";

/** 1株の中の配置の寸法(単位: 染色体の半径 = 1) */
export const STRAIN_LAYOUT = {
  /** プラスミドの半径の下限・上限(SPEC.md 7章) */
  plasmidMinRadius: 0.15,
  plasmidMaxRadius: 0.4,
  /** present: false の枠の半径 */
  absentFrameRadius: 0.25,
  /** 染色体の縁から、プラスミドの列の縁までの隙間 */
  columnGap: 0.3,
  /** プラスミドどうしの縦の隙間 */
  ringGap: 0.15,
} as const;

/** 細菌一覧の寸法(ワールド座標の単位) */
export const LIST_LAYOUT = {
  bodyWidth: BODY_SIZE.rodWidth,
  bodyHeight: BODY_SIZE.height,
  /** 細菌どうしの横の隙間 */
  bodyGap: 80,
  /** 体の縁から、中の環までの余白 */
  bodyPadding: 24,
  /** 球菌(円)の体の縁から、中の環を収める長方形の角までの余白(円に内接させるので、角の丸みの分は要らない) */
  coccusPadding: 14,
  /** 1行に並べる株の最大数(P5-1。これを超えたら折り返す) */
  maxPerRow: 5,
  /** 狭い画面(幅が narrowWidth 未満)での1行の最大数(2026-12-08。スマートフォン縦で株の名前が出るように) */
  maxPerRowNarrow: 3,
  /** 狭い画面とみなす幅(CSS px) */
  narrowWidth: 600,
  /** 行どうしの縦の隙間(体の下に株の名前が入る分) */
  rowGap: 240,
} as const;

/** 画面の幅から、一覧の1行の最大数を決める(SPEC.md 4章) */
export function listPerRow(viewportWidth: number): number {
  return viewportWidth < LIST_LAYOUT.narrowWidth ? LIST_LAYOUT.maxPerRowNarrow : LIST_LAYOUT.maxPerRow;
}

/** n 株を何行に分け、各行に何株置くか。上の行から詰める(6 → 3+3、7 → 4+3、10 → 5+5、11 → 4+4+3) */
export function listRows(n: number, maxPerRow: number = LIST_LAYOUT.maxPerRow): number[] {
  if (n <= 0) return [];
  const rows = Math.ceil(n / maxPerRow);
  const perRow = Math.ceil(n / rows);
  const out: number[] = [];
  for (let left = n; left > 0; left -= perRow) out.push(Math.min(perRow, left));
  return out;
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface RingLayout {
  repliconId: string;
  kind: Replicon["kind"];
  /** DNA 分子の名前(例「染色体」「pSYSA」)。プラスミドの環の中に出す(Q-18) */
  name: string;
  present: boolean;
  /** 長さ(bp)。present: false の枠は null */
  length: number | null;
  cx: number;
  cy: number;
  r: number;
  /**
   * 体に沿う閉曲線の環(ワールド座標の閉じた点の列。原点から時計回り)。なければ中心 (cx, cy)・半径 r の円。
   * そのときも r は周の長さ ÷ 2π(1ラジアンあたりの長さ。縮尺・L1 の濃さ・寄る倍率に使う)にする。
   * 段階 (1) ではどの株も持たない(docs/DESIGN.md 2.6「環のトラック」)
   */
  path?: readonly { x: number; y: number }[];
}

export interface StrainRings {
  rings: RingLayout[];
  /** 環全体を囲む枠(中心が原点になるように置いてある) */
  bounds: Box;
}

export interface BacteriumLayout {
  strainId: string;
  available: boolean;
  /** 体(角の丸い箱)。球菌は幅と高さが同じで、角の丸みが半分なので円になる */
  body: Box & {
    cornerRadius: number;
    shape: CellShape;
    /** 管の輪郭(ワールド座標の閉じた点の列。vibrio・spiral。なければ角の丸い箱) */
    outline?: readonly Pt[];
    /** 座布団(spiral): 環ごとの円。半径はワールド(環の半径 × HALO.factor)。画面ではさらに HALO.px を足す */
    halo?: readonly { cx: number; cy: number; r: number }[];
  };
  /** ワールド座標の環。準備中の枠は空 */
  rings: RingLayout[];
  /** 株の中の座標(染色体の半径 = 1)からワールドへの倍率 */
  scale: number;
}

/** プラスミドの半径: √(長さの比) を下限・上限に収める(SPEC.md 7章) */
export function plasmidRadius(plasmidLength: number, chromosomeLength: number): number {
  const { plasmidMinRadius, plasmidMaxRadius } = STRAIN_LAYOUT;
  return Math.min(plasmidMaxRadius, Math.max(plasmidMinRadius, Math.sqrt(plasmidLength / chromosomeLength)));
}

/**
 * 1株の中の環の配置。染色体(最初の present な chromosome)を左に半径 1 で置き、
 * ほかの DNA 分子(プラスミドと present: false の枠)を右に縦に並べる(列が染色体の直径より高くなるなら、
 * 右へ折り返して2列以上にする)。全体の中心が原点。
 */
export function layoutStrain(strain: Strain): StrainRings {
  const main = strain.replicons.find((r) => r.kind === "chromosome" && isPresent(r));
  if (!main || !isPresent(main)) throw new Error(`株 ${strain.id}: present な染色体がありません`);
  const others = strain.replicons.filter((r) => r !== main);
  const { absentFrameRadius, columnGap, ringGap } = STRAIN_LAYOUT;

  const radii = others.map((r) => (isPresent(r) ? plasmidRadius(r.length, main.length) : absentFrameRadius));
  // 列に分ける: 列の高さが染色体の直径(2)を超えるところで、次の列(右)へ折り返す(P4 タスクB)
  const columns: number[][] = [];
  let colHeight = 0;
  radii.forEach((r, i) => {
    const cur = columns[columns.length - 1];
    const h = colHeight + (cur && cur.length > 0 ? ringGap : 0) + r * 2;
    if (cur && cur.length > 0 && h > 2) {
      columns.push([i]);
      colHeight = r * 2;
    } else if (cur) {
      cur.push(i);
      colHeight = h;
    } else {
      columns.push([i]);
      colHeight = r * 2;
    }
  });

  const ring = (r: Replicon, cx: number, cy: number, radius: number): RingLayout => ({
    repliconId: r.id,
    kind: r.kind,
    name: r.name,
    present: r.present,
    length: r.present ? r.length : null,
    cx,
    cy,
    r: radius,
  });
  const rings: RingLayout[] = [ring(main, 0, 0, 1)];
  let left = 1 + columnGap;
  for (const col of columns) {
    const width = Math.max(...col.map((i) => radii[i]! * 2));
    const height = col.reduce((h, i) => h + radii[i]! * 2, 0) + ringGap * (col.length - 1);
    const x = left + width / 2;
    let y = -height / 2;
    for (const i of col) {
      const radius = radii[i]!;
      rings.push(ring(others[i]!, x, y + radius, radius));
      y += radius * 2 + ringGap;
    }
    left += width + columnGap / 2;
  }

  // 囲む枠を出し、中心が原点になるようにずらす
  const minX = Math.min(...rings.map((r) => r.cx - r.r));
  const maxX = Math.max(...rings.map((r) => r.cx + r.r));
  const minY = Math.min(...rings.map((r) => r.cy - r.r));
  const maxY = Math.max(...rings.map((r) => r.cy + r.r));
  const dx = (minX + maxX) / 2;
  const dy = (minY + maxY) / 2;
  return {
    rings: rings.map((r) => ({ ...r, cx: r.cx - dx, cy: r.cy - dy })),
    bounds: { x: minX - dx, y: minY - dy, width: maxX - minX, height: maxY - minY },
  };
}

/** 体の形の型(SPEC.md 4章)。appearance がなければ桿菌 */
export function shapeOf(strain: Strain): CellShape {
  return strain.appearance?.shape ?? "rod";
}

/** 体の幅(型の表。桿菌は bodyWidth、球菌は高さと同じ(円)) */
export function bodyWidthOf(shape: CellShape): number {
  return shapeType(shape).bodyWidth;
}

/** 環の配置(幅 w・高さ h)を体の中に収める倍率 */
export function innerScale(shape: CellShape, w: number, h: number): number {
  const { bodyWidth, bodyHeight, bodyPadding, coccusPadding } = LIST_LAYOUT;
  if (shapeType(shape).innerFit === "inscribed") {
    // 円に内接する長方形(縦横の比は環の配置と同じ)に収める: 対角線 = 直径 − 余白
    return (bodyHeight - coccusPadding * 2) / Math.hypot(w, h);
  }
  // 角の丸みの分も考えて、内側の箱は高さの余白を横にも取る
  const innerW = bodyWidth - bodyPadding * 2 - (bodyHeight - bodyPadding * 2) * 0.3;
  const innerH = bodyHeight - bodyPadding * 2;
  return Math.min(innerW / w, innerH / h);
}

/** 一覧で株が占める枠(体の幅によらず bodyWidth。体はその真ん中)。全体表示の範囲に使う */
export function slotBox(b: BacteriumLayout): Box {
  const { bodyWidth } = LIST_LAYOUT;
  return { x: b.body.x + b.body.width / 2 - bodyWidth / 2, y: b.body.y, width: bodyWidth, height: b.body.height };
}

/**
 * 細菌一覧の配置。displayOrder の順に横に並べ、1行に maxPerRow を超えたら折り返す(listRows。P5-1。狭い画面では3。listPerRow)。
 * 各行は中央にそろえ、全体の中心を (0, 0) にする。体の高さは全株で同じ。世界の座標は画面の大きさによらない。
 * どの株も同じ幅の枠(bodyWidth)に入れ、体はその真ん中に置く(形が変わっても、並びの位置と一覧の幅は変わらない)
 */
export function layoutList(strains: Strain[], maxPerRow: number = LIST_LAYOUT.maxPerRow): BacteriumLayout[] {
  const { bodyWidth: slot, bodyHeight, bodyGap, rowGap } = LIST_LAYOUT;
  const ordered = [...strains].sort((a, b) => a.displayOrder - b.displayOrder);
  const rows = listRows(ordered.length, maxPerRow);
  const totalHeight = rows.length * bodyHeight + Math.max(0, rows.length - 1) * rowGap;
  /** i 番目の株の行と、行の中の位置 */
  const cells = rows.flatMap((count, row) => Array.from({ length: count }, (_, col) => ({ row, col, count })));
  const shapes = ordered.map(shapeOf);
  return ordered.map((s, i) => {
    const bodyWidth = bodyWidthOf(shapes[i]!);
    const { row, col, count } = cells[i]!;
    const rowWidth = count * slot + Math.max(0, count - 1) * bodyGap;
    const x = -rowWidth / 2 + col * (slot + bodyGap) + (slot - bodyWidth) / 2;
    const top = -totalHeight / 2 + row * (bodyHeight + rowGap);
    const body = {
      x,
      y: top,
      width: bodyWidth,
      height: bodyHeight,
      cornerRadius: bodyHeight / 2,
      shape: shapes[i]!,
    };
    const type = shapeType(shapes[i]!);
    // 管の体(弧菌・らせん菌)と、体に沿う環の型(案4b の桿菌)は中心線を持つ
    const fit =
      type.tube || type.ringMode === "body"
        ? fitCenterline(unitCenterline(shapes[i]!, s.appearance?.shapeParams), {
            x,
            y: top,
            width: bodyWidth,
            height: bodyHeight,
          })
        : null;
    const fullBody: BacteriumLayout["body"] =
      fit && type.tube ? { ...body, outline: tubeOutline(fit.line, fit.thickness) } : body;
    if (!s.available) return { strainId: s.id, available: false, body: fullBody, rings: [], scale: 0 };
    if (fit && type.ringMode === "body") {
      const rings = bodyRings(s, fit.line, fit.thickness);
      return { strainId: s.id, available: true, body: fullBody, rings, scale: fit.thickness };
    }
    const inner = layoutStrain(s);
    const scale = innerScale(shapes[i]!, inner.bounds.width, inner.bounds.height) * type.ringScale;
    const cx = x + bodyWidth / 2;
    const cy = top + bodyHeight / 2;
    const rings = inner.rings.map((r) => ({ ...r, cx: cx + r.cx * scale, cy: cy + r.cy * scale, r: r.r * scale }));
    const withHalo: BacteriumLayout["body"] = type.halo
      ? { ...fullBody, halo: rings.map((r) => ({ cx: r.cx, cy: r.cy, r: r.r * HALO.factor })) }
      : fullBody;
    return { strainId: s.id, available: true, body: withHalo, rings, scale };
  });
}

/** 体に沿う環の寸法(docs/DESIGN.md 2.6「弧菌とらせん菌」。単位: 体の太さ = 1) */
export const BODY_RING_LAYOUT = {
  /** 体の縁から環の線までの余白(閉曲線は中心線から 太さ/2 − これ)。プラスミドの円どうしの間・体の縁との間にも使う */
  padding: 0.14,
  /** 閉曲線の幅の上限: 中心線のいちばん小さい曲がりの半径 × これ(内側の線がつぶれないように) */
  curvatureShare: 0.85,
  /** プラスミドの円の半径の上限(最大の比 0.4 のとき): 閉曲線の幅 × これ */
  plasmidShare: 0.8,
  /** 閉曲線の点の数 */
  points: 1440,
} as const;

/** 線の始めから長さ s の点。s が線の長さを超えたら、終わりの向きのまままっすぐ延ばす(体の端の丸みの中) */
function pointBeyond(line: readonly Pt[], s: number): Pt {
  const total = lineLength(line);
  if (s <= total) return pointAlong(line, s);
  const a = line[line.length - 2]!;
  const b = line[line.length - 1]!;
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  return { x: b.x + ((b.x - a.x) / len) * (s - total), y: b.y + ((b.y - a.y) / len) * (s - total) };
}

/**
 * 体の端のプラスミドの並び(段階 (3)。docs/DESIGN.md 2.6)。染色体の環の r(周 ÷ 2π)が R のとき、
 * 閉曲線の中心線の長さ head・円の半径 radii・隙間 gap(中心線に沿って測る。既定は R × 0.3)を返す。並びは中心線の右の端から端の丸みの中
 * (体の縁から pad を残す所)まで使い、右に寄せる。入りきらないときは head を 0 まで縮め、さらに円を小さくする
 */
export function endRow(
  ratios: readonly number[],
  R: number,
  opts: { total: number; d: number; pad: number; extend: number },
  gap: number = STRAIN_LAYOUT.columnGap * R,
): { head: number; radii: number[]; gap: number } {
  const { plasmidMaxRadius } = STRAIN_LAYOUT;
  const { plasmidShare } = BODY_RING_LAYOUT;
  const { total, d, pad, extend } = opts;
  if (ratios.length === 0) return { head: total, radii: [], gap: 0 };
  let radii = ratios.map((q) => Math.min(q * R, (q / plasmidMaxRadius) * d * plasmidShare));
  const between = pad * (ratios.length - 1);
  // 閉曲線の右の丸みの先(head + d)から gap をあけて並びを始め、並びの終わりは total + extend
  const room = total + extend - d - gap;
  let row = radii.reduce((a, r) => a + r * 2, 0) + between;
  if (row > room) {
    // 閉曲線を円まで縮めても入らない: 円(と円どうしの間)を同じ割合で小さくする
    const f = Math.max(0, room) / row;
    radii = radii.map((r) => r * f);
    row = room;
  }
  return { head: Math.max(0, room - row), radii, gap };
}

/**
 * 体に沿う環(弧菌。案4b なら桿菌も): 染色体は体に沿う閉曲線(原点は SPEC.md 4章の決まり、時計回り)、
 * プラスミドと present: false の枠は体の右の端の中、中心線の上に小さい円で並べる(endRow)。
 * 円と閉曲線の隙間は、どの型とも同じ「染色体の環の r × 0.3 以上」(SPEC.md 4章)
 */
export function bodyRings(strain: Strain, line: readonly Pt[], thickness: number): RingLayout[] {
  const main = strain.replicons.find((r) => r.kind === "chromosome" && isPresent(r));
  if (!main || !isPresent(main)) throw new Error(`株 ${strain.id}: present な染色体がありません`);
  const others = strain.replicons.filter((r) => r !== main);
  const { padding, curvatureShare, points } = BODY_RING_LAYOUT;
  const { absentFrameRadius } = STRAIN_LAYOUT;
  const pad = thickness * padding;
  // 閉曲線の幅(中心線から線まで)。中心線全体の曲がりで決めるので、短くしても変わらない
  const d = Math.min(thickness / 2 - pad, curvatureShare * minRadius(line));
  const total = lineLength(line);
  const ratios = others.map((r) => (isPresent(r) ? plasmidRadius(r.length, main.length) : absentFrameRadius));
  const opts = { total, d, pad, extend: thickness / 2 - pad };
  const loopOf = (head: number) =>
    startAtOrigin(resampleClosed(loopAround(lineHead(line, Math.max(head, 1e-6 * thickness)), d), points));
  const { columnGap } = STRAIN_LAYOUT;
  const centers = (row: ReturnType<typeof endRow>) => {
    let at = row.head + d + row.gap;
    return row.radii.map((radius) => {
      const c = pointBeyond(line, at + radius);
      at += radius * 2 + pad;
      return c;
    });
  };
  // 隙間と円の大きさは染色体の環の r で決まり、r は閉曲線の長さ(= 隙間)で決まるので、繰り返して決める。
  // 曲がった体では、中心線に沿った隙間より実際の距離が短いので、実際の距離が r × 0.3 に足りない分を足していく
  let R = closedLength(loopOf(total)) / (Math.PI * 2);
  let extra = 0;
  let row = endRow(ratios, R, opts);
  let loop = loopOf(row.head);
  // 前半は足りない分を足し・広すぎる分を戻して合わせ(半分ずつ)、後半は足りるまで足すだけにする(必ず隙間 ≥ r × 0.3 で終わる)
  for (let i = 0; i < 80 && ratios.length > 0; i++) {
    row = endRow(ratios, R, opts, columnGap * R + extra);
    loop = loopOf(row.head);
    const next = closedLength(loop) / (Math.PI * 2);
    const cs = centers(row);
    const minGap = Math.min(...cs.map((c, k) => distanceToClosed(c, loop) - row.radii[k]!));
    const want = columnGap * next;
    // 少しだけ広め(+0.2%)を目指す。足りなければ足し、広すぎれば戻す
    const miss = want * 1.002 - minGap;
    const settled = Math.abs(next - R) < 1e-6 * thickness && Math.abs(miss) < 1e-4 * want;
    R = next;
    if (minGap >= want && (settled || i >= 20)) break;
    extra = i < 20 ? Math.max(0, extra + miss * 0.6) : extra + Math.max(miss, 1e-4 * want);
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of loop) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  const ring = (r: Replicon, cx: number, cy: number, radius: number): RingLayout => ({
    repliconId: r.id,
    kind: r.kind,
    name: r.name,
    present: r.present,
    length: r.present ? r.length : null,
    cx,
    cy,
    r: radius,
  });
  const rings: RingLayout[] = [
    { ...ring(main, (minX + maxX) / 2, (minY + maxY) / 2, closedLength(loop) / (Math.PI * 2)), path: loop },
  ];
  centers(row).forEach((c, i) => rings.push(ring(others[i]!, c.x, c.y, row.radii[i]!)));
  return rings;
}
