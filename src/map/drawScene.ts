// 細菌一覧(L0)を描く(DESIGN.md 4.2)。データはすべて引数で受け取る(DESIGN.md 4.7)。
// 図形は screenGeometry で画面の近くだけの点列にしてから描く(1万倍でも崩れないように)。

import type { GeneStore } from "../model/geneStore";
import type { BacteriumLayout, RingLayout } from "../model/layout";
import type { PlacedGene, Strain } from "../model/types";
import type { DisplayMode } from "./displayName";
import {
  type DrawnLabel,
  type DrawnMark,
  type DrawnNote,
  drawGeneLabel,
  drawGenes,
  drawStar,
  FAVORITE_COLORS,
  type GeneLabelCandidate,
  type GeneLabelPlacement,
} from "./drawGenes";
import { boxHitsObstacle, type LabelCandidateBase, type Obstacle, resolveLabels, type ScreenBox } from "./labels";
import { niceScaleBar, ringBpPerPx, type ScaleBar } from "./scaleBar";
import { l1Alpha, listContentAlpha } from "./semantic";
import { type Camera, type Point, type Viewport, worldToScreen } from "./camera";
import { projectionFor } from "../model/projection";
import { HALO, shapeType } from "../model/shapes";
import { screenTrack, type Track } from "./track";
import { capsuleOutline, circleOutline, clipClosedPolyline, clipPolygon, clipRect, type Rect } from "./screenGeometry";

export const COLORS = {
  background: "#f9fafb",
  bodyFill: "#dcfce7",
  bodyStroke: "#16a34a",
  placeholderFill: "#e5e7eb",
  placeholderStroke: "#c4c8cf",
  ring: "#374151",
  absentFrame: "#9ca3af",
  label: "#1f2937",
  placeholderLabel: "#6b7280",
} as const;

export interface Scene {
  bacteria: BacteriumLayout[];
  strains: Strain[];
  genes: GeneStore;
  /** マウスを乗せているもの(押せる手応え。Q-16): 菌の id と、ラベルの key(DrawnLabel.key) */
  hover?: { strainId: string | null; labelKey: string | null; geneId?: string | null };
  /** 注目している遺伝子の id(L2 で濃い青にする) */
  focusGeneId?: string | null;
  /** 役割タグの絞り込み(F-05)で選んだタグ */
  filter?: ReadonlySet<string> | null;
  /** 表示名(F-06) */
  display?: DisplayMode;
  /** 探す文字の絞り込み(F-08): 当てはまる遺伝子の id(多すぎて出さないときは空)。null なら絞り込みなし */
  search?: ReadonlySet<string> | null;
  /** 「探す」の窓で選んでいる候補(地図でも目立たせる) */
  searchActive?: string | null;
  /** 地図の上に重なる画面の部品の矩形(ラベルが避ける。DESIGN.md 4.6.6 の決まり7) */
  avoid?: readonly ScreenBox[];
  /** 一覧の倍率(一覧では株の中身を出さない。semantic.ts の listContentAlpha) */
  listK?: number;
  /** お気に入り(F-11)。null・省略なら描かない(今までと同じ) */
  favorites?: FavoriteScene | null;
}

/** 地図に描くお気に入り(F-11。SPEC.md 4章) */
export interface FavoriteScene {
  /** 位置の分かったお気に入りの遺伝子の id */
  ids: ReadonlySet<string>;
  /** 環ごとの、位置の分かったお気に入りの遺伝子 */
  byRing: ReadonlyMap<string, readonly PlacedGene[]>;
  /** 株ごとの件数(保存している件数。一覧のバッジ) */
  countByStrain: ReadonlyMap<string, number>;
}

/** お気に入りの星の大きさ(外の半径 px): 環の半径の 15%、4〜7px */
export const favoriteStarRadius = (ringPx: number) => Math.max(4, Math.min(7, ringPx * 0.15));

/** 描いた結果のうち、画面の外(読み上げ・縮尺バー・テスト)へ伝えるもの */
export interface SceneInfo {
  /** 地図に置いたラベル */
  labels: DrawnLabel[];
  /** 置けなくて出さなかったラベル(読み上げ用の一覧にだけ残す。box は置こうとした最初の位置) */
  hiddenLabels: DrawnLabel[];
  /** 株の名前(一覧)。出さなかった株は text が null */
  strainNames: { strainId: string; text: string | null; box: ScreenBox | null }[];
  /** 描いた目盛り・帯(押せる場所) */
  marks: DrawnMark[];
  notes: DrawnNote[];
  scaleBar: (ScaleBar & { ringName: string; alpha: number; emphasized: boolean }) | null;
  /** 描いたお気に入りの星(F-11。テスト・読み上げ用) */
  favoriteStars?: { geneId: string; repliconId: string; x: number; y: number; r: number }[];
  /** 描いた件数のバッジ(一覧) */
  favoriteBadges?: { strainId: string; text: string; box: ScreenBox }[];
}

function fillOutline(ctx: CanvasRenderingContext2D, outline: Point[], rect: Rect, color: string): void {
  const poly = clipPolygon(outline, rect);
  if (poly.length < 3) return;
  ctx.beginPath();
  ctx.moveTo(poly[0]!.x, poly[0]!.y);
  for (const p of poly.slice(1)) ctx.lineTo(p.x, p.y);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function strokeOutline(
  ctx: CanvasRenderingContext2D,
  outline: Point[],
  rect: Rect,
  color: string,
  width: number,
): void {
  if (outline.length < 2) return;
  ctx.beginPath();
  for (const run of clipClosedPolyline(outline, rect)) {
    ctx.moveTo(run[0]!.x, run[0]!.y);
    for (const p of run.slice(1)) ctx.lineTo(p.x, p.y);
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

/** 管の輪郭(ワールド)を画面へ写す。体の箱が画面の外なら空(capsuleOutline と同じ) */
function tubeOnScreen(outline: readonly Point[], camera: Camera, tl: Point, w: number, h: number, rect: Rect): Point[] {
  if (tl.x + w < rect.minX || tl.x > rect.maxX || tl.y + h < rect.minY || tl.y > rect.maxY) return [];
  return outline.map((p) => worldToScreen(camera, p));
}

/** 座布団: 環ごとの円(半径 = 環の半径 × HALO.factor + HALO.px)。塗りは体の色、縁は体の縁の色の薄い破線 */
function drawHalo(
  ctx: CanvasRenderingContext2D,
  halo: readonly { cx: number; cy: number; r: number }[],
  camera: Camera,
  rect: Rect,
  fill: string,
  stroke: string,
): void {
  for (const hl of halo) {
    const c = worldToScreen(camera, { x: hl.cx, y: hl.cy });
    const outline = circleOutline(c.x, c.y, hl.r * camera.k + HALO.px, rect);
    if (outline.length === 0) continue;
    fillOutline(ctx, outline, rect, fill);
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.setLineDash([4, 4]);
    strokeOutline(ctx, outline, rect, stroke, 1.5);
    ctx.restore();
  }
}

function drawRing(ctx: CanvasRenderingContext2D, ring: RingLayout, camera: Camera, rect: Rect): void {
  const t = screenTrack(ring, camera);
  const outline = t.outline(rect);
  const width = ring.kind === "chromosome" ? 2 : 1.5;
  const compressed = ring.present && ring.length !== null ? projectionFor(ring).compressed : [];
  if (ring.present && compressed.length > 0) {
    // 遺伝子強調モード(F-10): 縮めた区間は点線、それ以外は実線
    drawEmphasizedRing(ctx, ring, t, rect, width);
  } else if (ring.present) {
    strokeOutline(ctx, outline, rect, COLORS.ring, width);
  } else {
    ctx.save();
    ctx.setLineDash([4, 4]);
    strokeOutline(ctx, outline, rect, COLORS.absentFrame, 1.5);
    ctx.restore();
  }
}

/** 遺伝子強調モードの環: 縮めた区間を点線、拡大した区間を実線で描く(SPEC.md 4章 F-10) */
function drawEmphasizedRing(
  ctx: CanvasRenderingContext2D,
  ring: RingLayout,
  t: Track,
  rect: Rect,
  width: number,
): void {
  const proj = projectionFor(ring);
  const arcs = proj.compressed.map((s) => proj.arcOf(s)).sort((a, b) => a.start - b.start);
  const stroke = (runs: Point[][]) => {
    ctx.beginPath();
    for (const run of runs) {
      ctx.moveTo(run[0]!.x, run[0]!.y);
      for (const p of run.slice(1)) ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
  };
  ctx.save();
  ctx.strokeStyle = COLORS.ring;
  ctx.lineWidth = width;
  ctx.lineCap = "butt";
  // 実線: 縮めた区間の間(arcs は角度の順。最後の区間の終わりから、1周して最初の区間の始まりまで)
  const solid: Point[][] = [];
  for (let i = 0; i < arcs.length; i++) {
    const from = arcs[i]!.end;
    let to = arcs[(i + 1) % arcs.length]!.start;
    while (to < from) to += Math.PI * 2;
    if (to - from > 1e-9) solid.push(...t.runs(from, to, rect));
  }
  stroke(solid);
  ctx.setLineDash([6, 5]);
  ctx.lineWidth = Math.max(1, width - 0.5);
  stroke(arcs.flatMap((a) => t.runs(a.start, a.end, rect)));
  ctx.restore();
}

export function drawScene(ctx: CanvasRenderingContext2D, scene: Scene, camera: Camera, viewport: Viewport): SceneInfo {
  const rect = clipRect(viewport.width, viewport.height);
  ctx.fillStyle = COLORS.background;
  ctx.fillRect(0, 0, viewport.width, viewport.height);
  ctx.lineJoin = "round";

  const strainOf = new Map(scene.strains.map((s) => [s.id, s]));
  const nameCands: StrainNameCandidate[] = [];
  /** 菌の体の画面の上の箱。株の名前は、ほかの菌の体にかからないように置く(一覧の折り返し。P5-1) */
  const bodyBoxes: Obstacle[] = [];
  const looks = new Map(scene.strains.map((s) => [s.id, s.appearance]));
  const badges: NonNullable<SceneInfo["favoriteBadges"]> = [];
  for (const b of scene.bacteria) {
    const tl = worldToScreen(camera, { x: b.body.x, y: b.body.y });
    const w = b.body.width * camera.k;
    const h = b.body.height * camera.k;
    const outline = b.body.outline
      ? tubeOnScreen(b.body.outline, camera, tl, w, h, rect)
      : capsuleOutline(tl.x, tl.y, w, h, rect);
    bodyBoxes.push({ kind: "rect", x: tl.x, y: tl.y, width: w, height: h });
    // 体の色は株ごと(SPEC.md 4章。appearance がなければ既定の色)
    const look = looks.get(b.strainId);
    const fill = b.available ? (look?.fill ?? COLORS.bodyFill) : COLORS.placeholderFill;
    const stroke = b.available ? (look?.stroke ?? COLORS.bodyStroke) : COLORS.placeholderStroke;
    fillOutline(ctx, outline, rect, fill);
    // マウスを乗せた、寄れる菌は縁を太くする
    const hovered = b.available && scene.hover?.strainId === b.strainId;
    strokeOutline(ctx, outline, rect, stroke, hovered ? 3.5 : 2);
    // 型ごとの飾り(体を塗ったあと・環を描く前。Q-32 D4。今はどの型も何も描かない)
    shapeType(b.body.shape).bodyDecor(ctx, { x: tl.x, y: tl.y, width: w, height: h });
    // 座布団(らせん菌。体のあと・環の前。docs/DESIGN.md 2.6)
    if (b.body.halo) drawHalo(ctx, b.body.halo, camera, rect, fill, stroke);
    for (const ring of b.rings) drawRing(ctx, ring, camera, rect);
    // お気に入りの件数のバッジ(F-11): 一覧の倍率だけ(株へ寄ると消える)。体の右上の角に重ねる
    const favCount = scene.favorites?.countByStrain.get(b.strainId) ?? 0;
    const badgeAlpha = scene.listK ? 1 - listContentAlpha(camera.k, scene.listK) : 0;
    if (favCount > 0 && badgeAlpha > 0 && b.available && h >= STRAIN_NAME_MIN_BODY_PX)
      badges.push(drawBadge(ctx, b.strainId, favCount, tl.x + w, tl.y, badgeAlpha));

    // 株名(L0 のラベル)。体の下に出す。体が小さすぎるとき(高さで見る。球菌は幅が狭いので、幅で見ると
    // 球菌だけ名前が消える。2026-12-08)と、大きく写って画面外のときは候補にしない。
    // 置き場所は遺伝子のラベルと一緒に決める(全文 → 短い名前 → 出さない。SPEC.md 4章)
    const labelY = tl.y + h + 20;
    const labelX = tl.x + w / 2;
    if (
      h >= STRAIN_NAME_MIN_BODY_PX &&
      labelY > -20 &&
      labelY < viewport.height + 20 &&
      labelX > -400 &&
      labelX < viewport.width + 400
    ) {
      const strain = strainOf.get(b.strainId);
      const font = `${b.available ? "600 " : ""}${STRAIN_NAME_FONT}`;
      ctx.font = font;
      const texts = [strain?.displayName ?? b.strainId, ...(strain?.shortName ? [strain.shortName] : [])];
      nameCands.push({
        kind: "strain",
        strainId: b.strainId,
        font,
        color: b.available ? COLORS.label : COLORS.placeholderLabel,
        priority: STRAIN_NAME_PRIORITY,
        order: Math.round(Math.abs(labelX - viewport.width / 2)),
        must: false,
        options: texts.map((text) => {
          const width = ctx.measureText(text).width;
          return {
            box: { x: labelX - width / 2, y: labelY - STRAIN_NAME_HEIGHT / 2, width, height: STRAIN_NAME_HEIGHT },
            value: { text, x: labelX, y: labelY },
          };
        }),
      });
    }
  }

  // 株のレベル(L1): 染色体の環が画面上で大きくなった細菌だけ
  const info: SceneInfo = { labels: [], hiddenLabels: [], strainNames: [], marks: [], notes: [], scaleBar: null };
  const geneCands: GeneLabelCandidate[] = [];
  const obstacles: Obstacle[] = (scene.avoid ?? []).map((r) => ({ kind: "rect" as const, ui: true, ...r }));
  const repliconNames = new Map(scene.strains.flatMap((s) => s.replicons.map((r) => [r.id, r.name] as const)));
  let viewing: { ring: RingLayout; dist: number; rPx: number; alpha: number } | null = null;
  const center = { x: viewport.width / 2, y: viewport.height / 2 };
  for (const b of scene.bacteria) {
    const chr = b.rings[0];
    if (!chr) continue;
    const alpha = l1Alpha(chr.r * camera.k) * listContentAlpha(camera.k, scene.listK);
    if (alpha <= 0) continue;
    // 環がどれも画面から十分に外れている株は描かない(描くものがない。ヒットの数え直しが毎コマ全遺伝子に及ぶのを避ける。P5-2)
    if (!b.rings.some((r) => ringNearViewport(r, camera, viewport))) continue;
    drawGenes(ctx, b.rings, scene.genes, camera, viewport, rect, alpha, geneCands, info.notes, obstacles, {
      hoverLabel: scene.hover?.labelKey,
      hoverGene: scene.hover?.geneId ?? null,
      marks: info.marks,
      focusGeneId: scene.focusGeneId,
      filter: scene.filter,
      display: scene.display,
      search: scene.search ?? null,
      searchActive: scene.searchActive ?? null,
      favorites: scene.favorites?.ids ?? null,
    });
    // 縮尺バーの「見ている環」: 画面の中心に一番近い環(中心が環の中なら距離 0)
    for (const ring of b.rings) {
      if (!ring.present || ring.length === null) continue;
      const t = screenTrack(ring, camera);
      const rPx = t.r;
      const dist = viewingDistance(t, center);
      if (!viewing || dist < viewing.dist || (dist === viewing.dist && rPx > viewing.rPx))
        viewing = { ring, dist, rPx, alpha };
    }
  }
  // お気に入り(F-11): 星は一覧でも描く(SPEC.md 4章の例外)。星とバッジはラベルが避ける
  if (scene.favorites && scene.favorites.byRing.size > 0) {
    info.favoriteStars = drawFavoriteStars(ctx, scene.bacteria, scene.favorites, camera, viewport, rect);
    for (const st of info.favoriteStars)
      obstacles.push({ kind: "rect", x: st.x - st.r, y: st.y - st.r, width: st.r * 2, height: st.r * 2 });
  }
  if (badges.length > 0) {
    info.favoriteBadges = badges;
    for (const bd of badges) obstacles.push({ kind: "rect", ...bd.box });
  }
  placeLabels(ctx, nameCands, geneCands, obstacles, bodyBoxes, viewport, info);

  if (viewing && viewing.ring.length !== null) {
    info.scaleBar = {
      ...niceScaleBar(ringBpPerPx({ length: viewing.ring.length, repliconId: viewing.ring.repliconId }, viewing.rPx)),
      ringName: repliconNames.get(viewing.ring.repliconId) ?? "",
      alpha: viewing.alpha,
      // 遺伝子強調モード(F-10): 縮尺は遺伝子の中のもの
      emphasized: projectionFor(viewing.ring).compressed.length > 0,
    };
  }
  return info;
}

/**
 * 画面の中心から環までの距離(縮尺バーの「見ている環」。中が 0)。円は中心までの距離 − 半径(今まで)、
 * 体に沿う環は線までの距離(囲む箱の中心は線から遠いので、中心からの距離では寄ったときに隣の環が選ばれる)
 */
export function viewingDistance(t: Track, center: Point): number {
  if (t.kind === "circle") return Math.max(0, Math.hypot(t.anchor.x - center.x, t.anchor.y - center.y) - t.r);
  return Math.max(0, t.nearest(center).h - t.r);
}

/** 株の名前の文字(L0) */
const STRAIN_NAME_FONT = "14px system-ui, sans-serif";
const STRAIN_NAME_HEIGHT = 18;
/** 株の名前を出す、体の画面の上の高さの下限(桿菌では、前の「幅 40px」と同じ) */
export const STRAIN_NAME_MIN_BODY_PX = 24;
/** 株の名前は遺伝子のラベルより先に場所を取る */
const STRAIN_NAME_PRIORITY = 100;

interface StrainNameCandidate extends LabelCandidateBase<{ text: string; x: number; y: number }> {
  kind: "strain";
  strainId: string;
  font: string;
  color: string;
}

/**
 * 株の名前と遺伝子のラベルを、画面の上でまとめて置いて描く(DESIGN.md 4.4 の第2段)。
 * 置いたものは info.labels・info.strainNames に、置けなかった遺伝子のラベルは info.hiddenLabels に入れる
 */
function placeLabels(
  ctx: CanvasRenderingContext2D,
  names: StrainNameCandidate[],
  genes: GeneLabelCandidate[],
  obstacles: Obstacle[],
  bodies: Obstacle[],
  viewport: Viewport,
  info: SceneInfo,
): void {
  // 株の名前は、菌の体(自分の体も、下の行の体も)にかかる置き方を採らない。
  // 体は遺伝子のラベルの障害物にはしない(株の視点では、ラベルは体の上に出るため)
  const offBody = (o: { box: ScreenBox }) => !bodies.some((b) => boxHitsObstacle(o.box, b));
  /** 全文(options[0])と短い名前(最後)のそれぞれ、体にかからなければその1つだけ。かかれば置き方なし */
  const only = (c: StrainNameCandidate, opt: StrainNameCandidate["options"][number]) => ({
    ...c,
    options: offBody(opt) ? [opt] : [],
  });
  // 株の名前は、全文で全部置けるならそのまま。1つでも置けなければ、全株そろえて短い名前にする
  // (1つだけ長い名前が場所を取って、隣の株の名前が消えないように。SPEC.md 4章)
  const fullOnly = names.map((c) => only(c, c.options[0]!));
  // 中心が画面の外にある名前(隣の株の、はみ出した名前)は、そろえるかどうかの判定に入れない
  const onScreen = (c: StrainNameCandidate) => {
    const b = c.options[0]!.box;
    const x = b.x + b.width / 2;
    return x >= 0 && x <= viewport.width;
  };
  const fullOk = resolveLabels(fullOnly, obstacles, viewport).every((p, i) => p !== null || !onScreen(names[i]!));
  const chosen = fullOk ? fullOnly : names.map((c) => only(c, c.options[c.options.length - 1]!));
  const all: (StrainNameCandidate | GeneLabelCandidate)[] = [...chosen, ...genes];
  const placed = resolveLabels<{ text: string; x: number; y: number } | GeneLabelPlacement>(all, obstacles, viewport);
  all.forEach((c, i) => {
    const p = placed[i];
    if (c.kind === "strain") {
      info.strainNames.push({
        strainId: c.strainId,
        text: p ? (p.value as { text: string }).text : null,
        box: p?.box ?? null,
      });
      if (!p) return;
      const v = p.value as { text: string; x: number; y: number };
      ctx.fillStyle = c.color;
      ctx.font = c.font;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(v.text, v.x, v.y);
      return;
    }
    if (p) {
      info.labels.push(drawGeneLabel(ctx, c, p as { box: ScreenBox; value: GeneLabelPlacement }));
    } else {
      const first = c.options[0]!;
      info.hiddenLabels.push({ ...c.label, text: first.value.text, box: first.box });
    }
  });
}

const BADGE_FONT = "600 12px system-ui, sans-serif";
const BADGE_HEIGHT = 18;

/** 件数のバッジ「★3」(体の右上の角 x,y に中心を寄せる) */
function drawBadge(
  ctx: CanvasRenderingContext2D,
  strainId: string,
  count: number,
  x: number,
  y: number,
  alpha: number,
): { strainId: string; text: string; box: ScreenBox } {
  const text = `★${count}`;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = BADGE_FONT;
  const width = Math.ceil(ctx.measureText(text).width) + 12;
  const box = { x: x - width + 4, y: y - BADGE_HEIGHT / 2, width, height: BADGE_HEIGHT };
  ctx.beginPath();
  ctx.roundRect(box.x, box.y, box.width, box.height, BADGE_HEIGHT / 2);
  ctx.fillStyle = FAVORITE_COLORS.badgeFill;
  ctx.fill();
  ctx.strokeStyle = FAVORITE_COLORS.stroke;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = FAVORITE_COLORS.stroke;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, box.x + box.width / 2, box.y + box.height / 2 + 0.5);
  ctx.restore();
  return { strainId, text, box };
}

/** お気に入りの星を環の線の上に描く(どの倍率でも。画面の外は描かない) */
function drawFavoriteStars(
  ctx: CanvasRenderingContext2D,
  bacteria: readonly BacteriumLayout[],
  fav: FavoriteScene,
  camera: Camera,
  viewport: Viewport,
  rect: Rect,
): NonNullable<SceneInfo["favoriteStars"]> {
  const out: NonNullable<SceneInfo["favoriteStars"]> = [];
  for (const b of bacteria)
    for (const ring of b.rings) {
      const list = fav.byRing.get(ring.repliconId);
      if (!list || list.length === 0 || !ring.present || ring.length === null) continue;
      if (!ringNearViewport(ring, camera, viewport)) continue;
      const t = screenTrack(ring, camera);
      const proj = projectionFor(ring);
      const r = favoriteStarRadius(t.r);
      for (const g of list) {
        const a = proj.arcOf(g.position).mid;
        const x = t.pointX(a, t.r);
        const y = t.pointY(a, t.r);
        if (x < rect.minX - r || x > rect.maxX + r || y < rect.minY - r || y > rect.maxY + r) continue;
        drawStar(ctx, x, y, r);
        out.push({ geneId: g.id, repliconId: ring.repliconId, x, y, r });
      }
    }
  return out;
}

/** 環(と、その外側に置く帯・ラベル・注記の余白)が画面にかかるか */
export const OFFSCREEN_MARGIN_PX = 400;
export function ringNearViewport(ring: RingLayout, camera: Camera, viewport: Viewport): boolean {
  // 円は今までの式のまま(毎コマ全部の環で呼ぶので、トラックを作らない)
  if (!ring.path) {
    const cx = ring.cx * camera.k + camera.x;
    const cy = ring.cy * camera.k + camera.y;
    const reach = ring.r * camera.k + OFFSCREEN_MARGIN_PX;
    return cx + reach >= 0 && cx - reach <= viewport.width && cy + reach >= 0 && cy - reach <= viewport.height;
  }
  return screenTrack(ring, camera).near(viewport, OFFSCREEN_MARGIN_PX);
}
