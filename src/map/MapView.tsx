import { interpolateZoom } from "d3-interpolate";
import { select } from "d3-selection";
import "d3-transition";
import { zoom, type ZoomBehavior, zoomIdentity } from "d3-zoom";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  adjacentStrain,
  type Focus,
  focusKey,
  focusToQuery,
  GENE_NOT_FOUND_MESSAGE,
  LIST,
  parentFocus,
  queryToFocus,
  sameFocus,
  strainOfGene,
} from "../focus/focus";
import { placedHits, tagHitIds, type TagMode } from "../filter/tagFilter";
import { viewForGene, viewForGroup, viewForHits, viewForList, viewForStrain } from "../focus/viewFor";
import { type ZoomOutMeasure, zoomOutStep } from "../focus/zoomOut";
import type { GeneStore } from "../model/geneStore";
import { type BacteriumLayout, slotBox } from "../model/layout";
import { createNeighborLoader, NEIGHBORS_LOAD_BP_PER_PX } from "../model/neighbors";
import {
  createTagIndexLoader,
  FAVORITES_TAG,
  type TagCount,
  tagList as buildTagList,
  tagModeFromQuery,
  tagModeToQueryValue,
  tagsFromQuery,
  tagsOfGene,
  tagsToQueryValue,
  withFavoritesTag,
} from "../model/tagIndex";
import { fetchAnnotationRows, fetchVisitorNotes, fetchVisitorRows, supabaseConfig } from "../model/supabase";
import { parseVisitorNotes, parseVisitorRows } from "../model/visitor";
import { nameKey, UNCLASSIFIED_TAG } from "../model/submission";
import { TAG_VOCABULARY } from "../model/tagIndex";
import { SubmitDialog, type SubmitTarget } from "./SubmitDialog";
import { type EmphasisInput, emphasisProjections, sameEmphasis } from "../model/emphasis";
import {
  blendProjection,
  type Projection,
  projectionFor,
  setProjections,
  uniformProjection,
} from "../model/projection";
import type { Gene, PlacedGene, Strain } from "../model/types";
import { type Camera, type Point, screenToWorld, unionBoxes, worldToScreen, ZOOM_RANGE } from "./camera";
import { screenTrack, worldTrack } from "./track";
import type { DrawnLabel, DrawnMark } from "./drawGenes";
import { drawScene, type FavoriteScene, type SceneInfo } from "./drawScene";
import { type FavoriteControl, GenePanel, panelInsets } from "./GenePanel";
import { FAVORITES_PANEL_ID, FavoritesButton, FavoritesPanel } from "./FavoritesPanel";
import {
  addFavorite,
  countByStrain,
  EMPTY as EMPTY_PERSONAL,
  exportDocument,
  exportFileName,
  type Favorite,
  favoriteKey,
  importDocument,
  IMPORT_MAX_BYTES,
  markExported,
  type PersonalData,
  removeFavorite,
  setMemo,
} from "../personal/favorites";
import { usePersonal } from "../personal/usePersonal";
import { TAG_PANEL_ID, TagFilter } from "./TagFilter";
import { type DisplayMode, labelText } from "./displayName";
import { DisplayNameSwitch } from "./DisplayNameSwitch";
import { EmphasisToggle } from "./EmphasisToggle";
import { type CandidateText, SearchBox, SEARCH_SHOW_LIMIT, tooManyText } from "./SearchBox";
import { matchIds, normalizeMemos, SEARCH_LIMIT, searchGenes } from "../search/search";
import { mergeInsets, revealShift } from "./reveal";
import { insetsAvoiding, tooSmallWithPanel } from "./tagPanelInsets";
import { bacteriumAt, labelAt, MARK_HIT_PAD, markAt, markTrack } from "./hitTest";
import { ringBpPerPx } from "./scaleBar";

/** 文字を打つ場所(そこでは ← → を菌の移動に使わない) */
function isTextInput(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false;
  return (
    t.isContentEditable ||
    t instanceof HTMLInputElement ||
    t instanceof HTMLTextAreaElement ||
    t instanceof HTMLSelectElement
  );
}

export const NO_HITS_MESSAGE = "該当なし: この株には、選んだ条件の遺伝子がありません";
/** タグの組み合わせが AND で、この株に全部を持つ遺伝子がないとき(SPEC.md 4章 F-05) */
export const NO_HITS_AND_MESSAGE =
  "該当なし: 選んだタグを全部持つ遺伝子は、この株にありません。タグを外すか「どれか」に切り替えてください";

export const PLACEHOLDER_MESSAGE = "この細菌のデータは準備中です";
const MESSAGE_MS = 2500;
/** 地図の上の知らせ(「該当なし」など)の高さ。左上の部品(0〜2段目)の下に出す */
const MESSAGE_Y = 200;
/** 性能の測定の印(e2e/perf.spec.ts が読む。docs/PERFORMANCE.md) */
export const FIRST_DRAW_MARK = "projectc:first-draw";
export const DRAW_MEASURE = "projectc:draw";
const DRAW_MEASURE_KEEP = 2000;
/** data-track に出す点の間引き(体に沿う環の 1440 点 → 180 点) */
const TRACK_ATTR_STEP = 8;
/** 名前で探す1回の時間の印(性能の測定用) */
export const SEARCH_MEASURE = "projectc:search";
/** 注目点へのアニメーションの長さ(ms)。interpolateZoom のすすめる長さをこの範囲に収める(DESIGN.md 4.3) */
export const ANIMATION_MS = { min: 500, max: 1600 } as const;
/** 遺伝子強調モードの切り替え・対象の変化で、環が縮む・伸びるアニメーションの長さ(ms。SPEC.md 4章 F-10) */
export const EMPHASIS_MS = 600;
export const EMPHASIS_NOTE = "遺伝子のない区間を縮めて表示中";
/** 遺伝子強調モードで、絞り込みがない(大きく見せる遺伝子がない)とき(P5-1b。SPEC.md 4章 F-10) */
export const EMPHASIS_EMPTY_NOTE = "タグか『探す』で選ぶと、その遺伝子を大きく見せます";
/** 菌の体を押して株へ寄るのは、いまの倍率が株の視点のこの倍以下のときだけ(遺伝子を見ている途中で急に引かないように) */
const STRAIN_CLICK_MAX_RATIO = 1.05;

/** 履歴に持たせる状態: このアプリの中で積んだ深さ(0 なら、ここより前はこのアプリの履歴ではない) */
interface HistoryState {
  projectcDepth: number;
  /** 積んだときの1つ下の注目点(focusKey)。引いて戻すとき、ここと同じなら履歴を1つ戻す(Q-20) */
  projectcPrev?: string;
}

/** 2つのカメラがほぼ同じか(位置は 0.5px、倍率は 0.1% まで) */
function sameCamera(a: Camera, b: Camera): boolean {
  return Math.abs(a.x - b.x) <= 0.5 && Math.abs(a.y - b.y) <= 0.5 && Math.abs(a.k / b.k - 1) <= 1e-3;
}

const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

interface Props {
  bacteria: BacteriumLayout[];
  strains: Strain[];
  genes: GeneStore;
}

interface Message {
  x: number;
  y: number;
  key: number;
  text: string;
}

/**
 * 地図(1枚のキャンバス)。カメラは d3-zoom が持ち、変わるたびに1コマだけ描き直す。
 * 操作: ドラッグでパン、ホイール・ピンチでズーム、ダブルクリック・ダブルタップで2倍(DESIGN.md 4.3)。
 */
export function MapView({ bacteria, strains, genes }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const labelsRef = useRef<HTMLUListElement>(null);
  const scaleRef = useRef<HTMLDivElement>(null);
  const backRef = useRef<() => void>(() => {});
  /** 隣の菌へ(Q-14): -1 は前、+1 は次 */
  const stepRef = useRef<(dir: -1 | 1) => void>(() => {});
  const closePanelRef = useRef<() => void>(() => {});
  /** 下見中の遺伝子へ寄る(パネルの「この遺伝子へ寄る」) */
  const focusPreviewRef = useRef<() => void>(() => {});
  /** 役割タグの絞り込み(F-05)を地図へ伝える: 当てはまる遺伝子の id(null なら絞り込みなし)。fit ならヒットに合わせて寄る */
  const filterRef = useRef<(ids: ReadonlySet<string> | null, fit: boolean, andActive: boolean) => void>(() => {});
  /** 選んだタグと組み合わせ(OR/AND)を URL に入れる(P5-1b。履歴は増やさない) */
  const tagUrlRef = useRef<(selected: ReadonlySet<string>, mode: TagMode) => void>(() => {});
  /** その株のタグの索引と、周辺の遺伝子のファイルを読む(ヒットの位置が要るため) */
  const tagDataRef = useRef<(strainId: string) => Promise<void>>(() => Promise.resolve());
  /** タグの一覧が開いているか(Esc はまず一覧を閉じる) */
  const tagPanelRef = useRef({ open: false, close: () => {} });
  /** 選んだタグの ID。開いたときの URL の tags から(知らない ID は無視) */
  const [selectedTags, setSelectedTags] = useState<ReadonlySet<string>>(() => tagsFromQuery(window.location.search));
  /** タグの組み合わせ(SPEC.md 4章 F-05。既定は OR)。開いたときの URL の tagmode から。ページを開いている間は覚えておく(Q-35) */
  const [tagMode, setTagMode] = useState<TagMode>(() => tagModeFromQuery(window.location.search));
  const [tagPanelOpen, setTagPanelOpen] = useState(false);
  /** タグの索引・周辺の遺伝子を読んだら増やす(ヒットと件数を数え直す) */
  const [tagVersion, setTagVersion] = useState(0);
  /** タグの索引と周辺の遺伝子を読み終えた株 */
  const [tagReady, setTagReady] = useState<ReadonlySet<string>>(() => new Set());
  /** タグを変えたあと、ヒットに合わせて寄るのを待っているか(URL にタグがあれば、開いたときも) */
  const tagFitPendingRef = useRef(selectedTags.size > 0);
  const tagIndex = useMemo(
    () =>
      createTagIndexLoader({
        base: import.meta.env.BASE_URL,
        fetch: (url) => fetch(url),
        onLoaded: () => setTagVersion((v) => v + 1),
      }),
    [],
  );
  /** 株の視点の手がかり(P5-1b): 遺伝子がまだ出ない倍率の間だけ、描くときに出す */
  const hintRef = useRef<HTMLSpanElement>(null);
  /** 狭い画面の手がかり(「タグ」の段に出す。上の段は「‹ 前の菌」「次の菌 ›」で埋まるため) */
  const hintNarrowRef = useRef<HTMLSpanElement>(null);
  /** 表示名(F-06)。表示の設定なので、注目点・URL とは別に持つ */
  const displayRef = useRef<(mode: DisplayMode) => void>(() => {});
  const displayMenuRef = useRef({ open: false, close: () => {} });
  const [displayMode, setDisplayMode] = useState<DisplayMode>("symbol");
  const [displayMenuOpen, setDisplayMenuOpen] = useState(false);
  /** 遺伝子強調モード(F-10)。表示の設定なので、注目点・URL とは別に持つ */
  const emphasisRef = useRef<(on: boolean) => void>(() => {});
  const [emphasized, setEmphasized] = useState(false);
  /** 名前で探す(F-08) */
  const searchRef = useRef({ open: false, close: () => {} });
  const openSearchRef = useRef<() => void>(() => {});
  /** 周辺の遺伝子のファイルをまとめて読む(「探す」と送信の窓) */
  const ensureNeighborsAllRef = useRef<() => void>(() => {});
  /** 訪問者の遺伝子を読み直す(送ったあと。タスク6-1) */
  const reloadVisitorsRef = useRef<() => void>(() => {});
  const chooseRef = useRef<(g: Gene) => void>(() => {});
  /**
   * 探す文字の絞り込みを地図へ伝える(F-08): 当てはまる id(多すぎて出さないときは空、なければ null)。
   * fit なら、タグを変えたときと同じくヒットに合わせて寄る
   */
  const searchFilterRef = useRef<(ids: ReadonlySet<string> | null, tooMany: boolean, fit: boolean) => void>(() => {});
  /** 絞り込みに合わせて寄る(タグを変えたときと同じ。F-05・F-08) */
  const fitHitsRef = useRef<() => void>(() => {});
  /** 描き直す(画面の部品の矩形が変わったとき。ラベルは部品を避けるので。DESIGN.md 4.4) */
  const redrawRef = useRef<() => void>(() => {});
  /** 「探す」の窓で選んでいる候補を地図へ伝える */
  const searchActiveRef = useRef<(id: string | null) => void>(() => {});
  /** 探す文字(F-08)。窓を閉じても残る絞り込み。URL には入れない */
  const [searchQuery, setSearchQuery] = useState("");
  /** 「それでも表示する」を押した文字(200件を超えても全部出す) */
  const [searchForced, setSearchForced] = useState<string | null>(null);
  const searchQueryRef = useRef("");
  /** 窓を開いたときの文字(閉じたときに変わっていれば、ヒットに合わせて寄る) */
  const queryAtOpenRef = useRef("");
  /** × で解除したあと、地図へ伝えるときに寄る */
  const fitPendingRef = useRef(false);
  const [searchOpen, setSearchOpen] = useState(false);
  /** 遺伝子を追加・補足する窓(タスク6-1)。閉じていれば null */
  const [submitTarget, setSubmitTarget] = useState<SubmitTarget | null>(null);
  const [submitKey, setSubmitKey] = useState(0);
  /** 訪問者の補足を読み直すたびに増える */
  const [notesVersion, setNotesVersion] = useState(0);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchVersion, setSearchVersion] = useState(0);
  /** 訪問者の遺伝子(F-09 前半)を読んだ結果。保存先がない(環境変数なし)ときは "none" */
  const [visitorStatus, setVisitorStatus] = useState<"none" | "loading" | "ok" | "error">(() =>
    supabaseConfig() ? "loading" : "none",
  );
  const [message, setMessage] = useState<Message | null>(null);
  const [focusUi, setFocusUi] = useState<Focus>(LIST);
  /** 詳細パネルに出している遺伝子(閉じていれば null) */
  const [panelGene, setPanelGene] = useState<Gene | null>(null);
  /** 詳細パネルが下見(株の視点で1回押した遺伝子。注目点ではない)か */
  const [panelPreview, setPanelPreview] = useState(false);
  /** お気に入りと自分だけのメモ(F-11・F-12)。ブラウザだけに保存 */
  const { data: personal, problem: personalProblem, store: personalStore } = usePersonal();
  /** お気に入りを地図へ伝える */
  const favoritesRef = useRef<(d: PersonalData) => void>(() => {});
  const [favPanelOpen, setFavPanelOpen] = useState(false);
  const favPanelRef = useRef({ open: false, close: () => {} });
  const [favNotice, setFavNotice] = useState<string | null>(null);
  /** 「★だけ」を押す前のタグ(もう一度押すと戻す) */
  const favOnlyPrevRef = useRef<ReadonlySet<string> | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const world = unionBoxes(bacteria.map(slotBox));
    const margin = Math.max(world.width, world.height) * 2;
    let camera: Camera = { x: 0, y: 0, k: 1 };
    let fitK = 1;
    let size = { width: 0, height: 0 };
    let frame = 0;
    let fitted = false;
    let firstDrawn = false;
    let drawCount = 0;
    let info: SceneInfo = { labels: [], hiddenLabels: [], strainNames: [], marks: [], notes: [], scaleBar: null };
    /** 探して寄ったときの輪(F-08): 寄り終えるのを待っている遺伝子と、輪を描き始めた時刻 */
    let pulseWaiting: string | null = null;
    let pulse: { geneId: string; t0: number } | null = null;
    /** 手の操作を始めたときの倍率(Q-20: 引いたかどうかを見る) */
    let gestureStartK = Infinity;
    let hover: { strainId: string | null; labelKey: string | null; geneId: string | null } = {
      strainId: null,
      labelKey: null,
      geneId: null,
    };
    /** 最後に押した道具(マウスか指か。目盛りの当たり判定の広さを分ける) */
    let lastPointerType = "mouse";
    const onPointerDown = (e: PointerEvent) => {
      lastPointerType = e.pointerType || "mouse";
    };
    const focusCtx = { strains, genes };
    /** 詳細パネルが開いているか(遺伝子にフォーカスすると開き、× で閉じる) */
    let panelOpen = false;
    /**
     * 下見中の遺伝子(SPEC.md 3章): 株の視点で遺伝子名を1回押すと、注目点・URL・カメラを変えずに詳細だけを出す。
     * 同じ名前をもう一度押すか「この遺伝子へ寄る」で、その遺伝子へフォーカスする
     */
    let preview: string | null = null;
    /** 役割タグの絞り込み(F-05): 選んだタグに当てはまる遺伝子の id(null なら絞り込みなし)。注目点とは別に持つ */
    let filter: ReadonlySet<string> | null = null;
    /** タグの組み合わせが AND で、タグが2つ以上か(0件の知らせの文を変える) */
    let tagAndActive = false;
    /** URL の tags の値(P5-1b) */
    let tagParam: string | null = tagsToQueryValue(tagsFromQuery(window.location.search));
    /** URL の tagmode の値(AND でタグが2つ以上のときだけ "and") */
    let tagModeParam: string | null = tagModeToQueryValue(
      tagModeFromQuery(window.location.search),
      tagsFromQuery(window.location.search),
    );
    /** 表示名(F-06)。表示の設定なので、注目点・URL とは別に持つ。変えてもカメラは動かさない */
    let display: DisplayMode = "symbol";
    /** 探す文字の絞り込み(F-08): 当てはまる id(多すぎて出さないときは空)。表示の設定 */
    let search: ReadonlySet<string> | null = null;
    /** 当てはまるものが多すぎて、地図に出していないか(「該当なし」を出さない) */
    let tooManyOnMap = false;
    /** 「探す」の窓で選んでいる候補 */
    let searchActive: string | null = null;
    /**
     * 遺伝子強調モード(F-10)。表の作り直しは、モード・対象(絞り込み・注目中の遺伝子)が変わったときだけ。
     * 切り替えは、いまの変換から新しい変換へ角度を混ぜるアニメーションでつなぐ
     */
    let emphasis = false;
    let emphasisKey: { on: boolean; input: EmphasisInput } | null = null;
    /** 行き先の変換の表(null なら通常) */
    let projTarget: ReadonlyMap<string, Projection> | null = null;
    /** 混ぜている途中: 元の表・行き先の表・始めた時刻・遺伝子の視点で画面に残す遺伝子 */
    let blend: {
      from: ReadonlyMap<string, Projection>;
      to: ReadonlyMap<string, Projection>;
      t0: number;
      anchor: { geneId: string; screen: Point; sizePx: number } | null;
    } | null = null;
    const allRings = bacteria.flatMap((b) => b.rings).filter((r) => r.present && r.length !== null);
    canvas.dataset.emphasis = "off";
    /** お気に入り(F-11): 保存しているものと、地図に描く形(周辺の遺伝子を読んだら作り直す) */
    let favData: PersonalData = EMPTY_PERSONAL;
    let favScene: FavoriteScene | null = null;
    let favStale = true;
    const repliconSets = new Map(strains.map((st) => [st.id, new Set(st.replicons.map((r) => r.id))] as const));
    const buildFavScene = (): FavoriteScene | null => {
      if (favData.items.size === 0) return null;
      const ids = new Set<string>();
      const byRing = new Map<string, PlacedGene[]>();
      for (const f of favData.items.values()) {
        const set = repliconSets.get(f.strainId);
        const g = set ? genes.findByLocusTag(f.locusTag, set) : undefined;
        if (!g || !g.position || g.origin === "visitor") continue;
        ids.add(g.id);
        const list = byRing.get(g.repliconId) ?? [];
        list.push(g as PlacedGene);
        byRing.set(g.repliconId, list);
      }
      return { ids, byRing, countByStrain: countByStrain(favData) };
    };
    // 周辺の遺伝子(Q-13): 寄ったときに1回だけ読む。読めたら描き直す
    const neighbors = createNeighborLoader(
      strains.flatMap((s) => s.replicons),
      genes,
      {
        base: import.meta.env.BASE_URL,
        fetch: (url) => fetch(url),
        onLoaded: () => {
          favStale = true;
          schedule();
          setTagVersion((v) => v + 1);
        },
      },
    );
    /** お気に入りのある株の周辺の遺伝子を読む(位置が要るため。0 件なら読まない。最初に描いたあと) */
    const loadFavNeighbors = () => {
      const wanted = new Set([...favData.items.values()].map((f) => f.strainId));
      for (const st of strains)
        if (wanted.has(st.id)) for (const r of st.replicons) if (r.present) void neighbors.ensure(r.id);
    };
    favoritesRef.current = (d) => {
      if (d === favData) return;
      favData = d;
      favStale = true;
      if (firstDrawn) loadFavNeighbors();
      schedule();
    };
    tagDataRef.current = (strainId) => {
      const s = strains.find((x) => x.id === strainId);
      return Promise.all([tagIndex.ensure(strainId), ...(s?.replicons ?? []).map((r) => neighbors.ensure(r.id))]).then(
        () => {},
      );
    };
    let disposed = false;
    // 訪問者の遺伝子(F-09 前半。SPEC.md 6章): 最初に描いたあとで1回だけ読み、遺伝子の集まりに足す。
    // 読めなくても地図はそのまま(初期データと周辺の遺伝子だけ)。読み終えた(読めなかった)ら解ける
    let visitorsLoaded: () => void = () => {};
    const visitorsReady = new Promise<void>((resolve) => (visitorsLoaded = resolve));
    const visitorConfig = supabaseConfig();
    const loadVisitors = () => {
      if (!visitorConfig) return visitorsLoaded();
      void fetchVisitorRows(visitorConfig)
        .then((rows) => {
          if (disposed) return;
          const parsed = parseVisitorRows(
            rows,
            strains.flatMap((st) => st.replicons),
          );
          genes.add(parsed.genes.filter((g) => !genes.findById(g.id)));
          setVisitorStatus("ok");
          setSearchVersion((v) => v + 1);
          // 遺伝子強調モードの対象(詳細のある遺伝子)が増えたので、縮め方を作り直す
          emphasisKey = null;
          refreshEmphasis();
          schedule();
        })
        .catch(() => {
          if (!disposed) setVisitorStatus("error");
        })
        .finally(() => visitorsLoaded());
    };
    reloadVisitorsRef.current = loadVisitors;

    /**
     * 地図の上に重なる画面の部品(data-map-avoid)の矩形。キャンバスの座標で(DESIGN.md 4.6.6 の決まり7)。
     * 詳細パネルが滑って出る間も追えるように、毎コマ測る(配置が変わっていなければ測るのは軽い)
     */
    const avoidRects = () => {
      const c = canvas.getBoundingClientRect();
      const out: { x: number; y: number; width: number; height: number }[] = [];
      document.querySelectorAll<HTMLElement>("[data-map-avoid]").forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return;
        out.push({ x: r.left - c.left, y: r.top - c.top, width: r.width, height: r.height });
      });
      return out;
    };
    /**
     * 一覧の視点: 左上の部品(0段目・「探す」)に一覧がかかる画面(スマートフォン横など)では、その下に収める。
     * どの視点でも同じ位置にある部品だけを見る(一覧の倍率が、今の視点で変わらないように)
     */
    const listView = () => {
      const c = canvas.getBoundingClientRect();
      const avoid: { x: number; y: number; width: number; height: number }[] = [];
      document
        .querySelectorAll<HTMLElement>('[data-testid="emphasis-toggle"], [data-testid="search-button"]')
        .forEach((el) => {
          const r = el.getBoundingClientRect();
          if (r.width > 0 && r.height > 0)
            avoid.push({ x: r.left - c.left, y: r.top - c.top, width: r.width, height: r.height });
        });
      return viewForList(world, size, avoid);
    };
    const draw = () => {
      frame = 0;
      const ctx = canvas.getContext("2d");
      if (!ctx || size.width === 0) return;
      const dpr = window.devicePixelRatio || 1;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // 下見中の遺伝子も、注目中と同じく目立たせる(太字・目盛りの色。絞り込み中も残す)
      const focusGeneId = focus.kind === "gene" ? focus.geneId : preview;
      stepBlend();
      if (favStale) {
        favScene = buildFavScene();
        favStale = false;
      }
      const t0 = performance.now();
      info = drawScene(
        ctx,
        {
          bacteria,
          strains,
          genes,
          hover,
          focusGeneId,
          filter,
          display,
          search,
          searchActive,
          avoid: avoidRects(),
          // 一覧では株の中身を出さない(2株以上のとき。1株だけの一覧は、株の視点とほぼ同じ倍率になるため)
          listK: bacteria.length >= 2 ? fitK : undefined,
          favorites: favScene,
        },
        camera,
        size,
      );
      // 性能の測定用(docs/PERFORMANCE.md): 1回の描画にかかった時間と、最初に描いた時刻
      performance.measure(DRAW_MEASURE, { start: t0 });
      // 記録がたまり続けないように、ときどき消す(測定は1回あたり数百コマなので足りる)
      if (++drawCount % DRAW_MEASURE_KEEP === 0) performance.clearMeasures(DRAW_MEASURE);
      if (!firstDrawn) {
        firstDrawn = true;
        performance.mark(FIRST_DRAW_MARK);
        window.setTimeout(loadVisitors, 0);
        loadFavNeighbors();
      }
      drawPulse(ctx);
      publish(info);
      // 株の視点の手がかり(P5-1b): 絞り込みがなく、遺伝子がまだ1つも出ていない間だけ
      const hideHint = focus.kind !== "strain" || filter !== null || search !== null || info.marks.length > 0;
      for (const hint of [hintRef.current, hintNarrowRef.current])
        if (hint && hint.hidden !== hideHint) hint.hidden = hideHint;
      // 周辺の遺伝子: 画面に見えている環で 1px あたりの塩基数が閾値以下になったら読み始める
      // (見えていない隣の菌の分は読まない。Q-18 で株が2つになったため)
      for (const b of bacteria)
        for (const r of b.rings)
          if (
            r.present &&
            r.length !== null &&
            ringBpPerPx({ length: r.length, repliconId: r.repliconId }, r.r * camera.k) <= NEIGHBORS_LOAD_BP_PER_PX &&
            screenTrack(r, camera).onScreen(size)
          )
            neighbors.request(r.repliconId);
      // テストと読み上げ用: カメラと、各細菌の画面上の位置
      canvas.dataset.camera = `${camera.x},${camera.y},${camera.k}`;
      // テスト用: 描いた目盛りの遺伝子の id(名前は置ける所にしか出ないので、出ていることは目盛りで確かめる)
      const markIds = info.marks.map((m) => m.geneId).join(",");
      if (canvas.dataset.marks !== markIds) canvas.dataset.marks = markIds;
      canvas.dataset.fitK = String(fitK);
      publishArcs();
      listRef.current?.querySelectorAll<HTMLLIElement>("li").forEach((li, i) => {
        const b = bacteria[i];
        if (!b) return;
        const tl = worldToScreen(camera, { x: b.body.x, y: b.body.y });
        li.dataset.body = [tl.x, tl.y, b.body.width * camera.k, b.body.height * camera.k].join(",");
        // 地図に出した株の名前と矩形(出さなかったときは空。SPEC.md 4章)
        const nm = info.strainNames.find((n) => n.strainId === b.strainId);
        li.dataset.name = nm?.text ?? "";
        li.dataset.nameBox = nm?.box ? [nm.box.x, nm.box.y, nm.box.width, nm.box.height].join(",") : "";
        const chr = b.rings[0];
        if (chr) {
          const c = worldToScreen(camera, { x: chr.cx, y: chr.cy });
          li.dataset.chromosome = [c.x, c.y, chr.r * camera.k].join(",");
        }
        // すべての環(プラスミドの枠を含む)。「id,cx,cy,r」を「;」でつなぐ
        li.dataset.rings = b.rings
          .map((r) => {
            const c = worldToScreen(camera, { x: r.cx, y: r.cy });
            return [r.repliconId, c.x, c.y, r.r * camera.k].join(",");
          })
          .join(";");
        // 体に沿う環の画面の線(8点ごと。「x,y」を「;」でつなぐ)。円の環の株には出さない(段階 (2)。画面のテスト用)
        const pathRing = b.rings.find((r) => r.path);
        if (pathRing?.path) {
          li.dataset.track = pathRing.path
            .filter((_, k) => k % TRACK_ATTR_STEP === 0)
            .map((q) => {
              const p = worldToScreen(camera, q);
              return `${p.x},${p.y}`;
            })
            .join(";");
        }
      });
    };
    // 描いた結果を、縮尺バーと見えない一覧(読み上げ・テスト用)へ
    const publish = (info: SceneInfo) => {
      const bar = scaleRef.current;
      if (bar) {
        const s = info.scaleBar;
        bar.hidden = !s;
        if (s) {
          bar.style.opacity = String(s.alpha);
          bar.dataset.ring = s.ringName;
          (bar.querySelector(".scale-bar-line") as HTMLElement).style.width = `${s.px}px`;
          // 縦のバー(縦横の縮尺は同じなので、横と同じ長さ。SPEC.md 7章)。角(横のバーの左下)から測る
          // ので、横のバーの高さ(6px。styles.css)の分だけ短くする
          (bar.querySelector(".scale-bar-vline") as HTMLElement).style.height = `${Math.max(0, s.px - 6)}px`;
          (bar.querySelector(".scale-bar-text") as HTMLElement).textContent = s.emphasized
            ? `${s.text}（遺伝子の中・${s.ringName}）`
            : `${s.text}（${s.ringName}）`;
          // 注記は強調中だけ(通常のときは文字も空にして、縮尺の文字だけにする)。
          // 強調モードで絞り込みがないときは、選び方の一言(P5-1b)
          const note = bar.querySelector(".scale-bar-note") as HTMLElement;
          const empty = emphasis && filter === null && (search === null || tooManyOnMap);
          const noteText = s.emphasized ? EMPHASIS_NOTE : empty ? EMPHASIS_EMPTY_NOTE : "";
          note.hidden = noteText === "";
          note.textContent = noteText;
          bar.dataset.emphasized = String(s.emphasized);
        }
      }
      const ul = labelsRef.current;
      if (ul) {
        // 毎コマ作り直すと、スマートフォンで重くなる(T7 の測定)。項目の数だけそろえて使い回し、
        // 変わった中身だけを書き換える
        const items: { text: string; data: Record<string, string> }[] = [
          ...info.labels.map((l) => ({
            text: l.names.join("、"),
            data: {
              kind: "label",
              text: l.text,
              replicon: l.repliconId,
              symbols: l.symbols.join(","),
              starts: l.starts.join(","),
              box: [l.box.x, l.box.y, l.box.width, l.box.height].join(","),
              ringCenter: [l.ringCenter.x, l.ringCenter.y].join(","),
              tick: [l.tick.x, l.tick.y].join(","),
              origin: l.neighborOnly ? "neighbor" : "detailed",
              ...(l.hit ? { hit: "true" } : {}),
              ...(l.focused ? { focused: "true" } : {}),
              ...(l.active ? { active: "true" } : {}),
              ...(favScene && l.geneIds.some((id) => favScene!.ids.has(id)) ? { favorite: "true" } : {}),
              // 引き出し線(体に沿う環のラベルだけ。「x,y」を「;」でつなぐ)
              ...(l.leader ? { leader: l.leader.map((q) => `${q.x},${q.y}`).join(";") } : {}),
            },
          })),
          // 置けなくて地図に出さなかったラベル(読み上げ用には残す。押せない)
          ...info.hiddenLabels.map((l) => ({
            text: l.names.join("、"),
            data: {
              kind: "label-hidden",
              text: l.text,
              replicon: l.repliconId,
              symbols: l.symbols.join(","),
              starts: l.starts.join(","),
              origin: l.neighborOnly ? "neighbor" : "detailed",
            },
          })),
          ...info.notes.map((n) => ({
            text: n.text,
            data: { kind: n.kind, replicon: n.repliconId, pos: [n.x, n.y].join(",") },
          })),
          // お気に入りの星(F-11。一覧でも描く)と一覧の件数のバッジ
          ...(info.favoriteStars ?? []).map((st) => ({
            text: `★お気に入り ${genes.findById(st.geneId)?.symbol ?? ""}`,
            data: {
              kind: "favorite",
              gene: st.geneId,
              replicon: st.repliconId,
              box: [st.x - st.r, st.y - st.r, st.r * 2, st.r * 2].join(","),
            },
          })),
          ...(info.favoriteBadges ?? []).map((bd) => ({
            text: `お気に入り ${bd.text.replace("★", "")} 件`,
            data: {
              kind: "favorite-badge",
              strain: bd.strainId,
              text: bd.text,
              box: [bd.box.x, bd.box.y, bd.box.width, bd.box.height].join(","),
            },
          })),
        ];
        while (ul.children.length > items.length) ul.lastElementChild!.remove();
        while (ul.children.length < items.length) ul.appendChild(document.createElement("li"));
        items.forEach((item, i) => {
          const li = ul.children[i] as HTMLLIElement;
          if (li.textContent !== item.text) li.textContent = item.text;
          for (const k of Object.keys(li.dataset)) if (!(k in item.data)) delete li.dataset[k];
          for (const [k, v] of Object.entries(item.data)) if (li.dataset[k] !== v) li.dataset[k] = v;
        });
      }
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(draw);
    };

    // ---- 遺伝子強調モード(F-10。SPEC.md 4章) ----
    const emphasisInput = (): EmphasisInput => ({
      filter,
      search,
      tooMany: tooManyOnMap,
      focusGeneId: focus.kind === "gene" ? focus.geneId : null,
    });
    /** いま描いている変換の表(全部の環) */
    const currentTable = () => new Map(allRings.map((r) => [r.repliconId, projectionFor(r)] as const));
    const fullTable = (t: ReadonlyMap<string, Projection> | null) =>
      new Map(allRings.map((r) => [r.repliconId, t?.get(r.repliconId) ?? uniformProjection(r.length!)] as const));
    /** 注目中の遺伝子の、画面上の中心と大きさ(遺伝子の視点で切り替えたとき、カメラを合わせるため) */
    const geneOnScreen = (geneId: string) => {
      const g = genes.findById(geneId);
      const ring = g?.position ? ringOf(g.repliconId) : undefined;
      if (!g?.position || !ring) return null;
      const arc = projectionFor(ring).arcOf(g.position);
      const t = screenTrack(ring, camera);
      return {
        screen: t.point(arc.mid, t.r),
        sizePx: t.r * (arc.end - arc.start),
      };
    };
    /**
     * モード・対象が変わったら、変換の表を作り直す。animate なら、いまの見え方から混ぜてつなぐ。
     * 寄る先の計算(viewFor など)は、行き先の表で行う(withTarget)。
     * keep: 遺伝子の視点なら、注目中の遺伝子を画面の同じ場所・同じ大きさに保つ(カメラを動かさない変化のとき。
     * 別の遺伝子へ寄るときは、寄るカメラに任せるので false)
     */
    const refreshEmphasis = (keep = true) => {
      const input = emphasisInput();
      if (emphasisKey && emphasisKey.on === emphasis && (!emphasis || sameEmphasis(emphasisKey.input, input))) return;
      emphasisKey = { on: emphasis, input };
      const next = emphasis ? emphasisProjections(allRings, genes, input) : null;
      const from = currentTable();
      projTarget = next;
      canvas.dataset.emphasis = emphasis ? "on" : "off";
      // 遺伝子の視点で、モード・対象が変わったとき: 注目中の遺伝子が画面の同じ場所・同じ大きさに残るようにする
      const anchorId = keep && focus.kind === "gene" && size.width > 0 ? focus.geneId : null;
      const at = anchorId ? geneOnScreen(anchorId) : null;
      if (reducedMotion() || size.width === 0) {
        blend = null;
        setProjections(next);
        if (anchorId && at && !canvas.dataset.animating) keepGene({ geneId: anchorId, ...at });
        schedule();
        return;
      }
      blend = {
        from,
        to: fullTable(next),
        t0: performance.now(),
        anchor: anchorId && at ? { geneId: anchorId, ...at } : null,
      };
      canvas.dataset.emphasisAnimating = "true";
      schedule();
    };
    /**
     * テスト用(遺伝子強調モード。e2e/emphasis.acceptance.spec.ts): いまの変換での、詳細のある遺伝子の弧(ラジアン)と、
     * 縮めた区間(点線)の元の長さ(bp)と弧。「id:弧」と「環,bp,弧」を「;」でつなぐ。変換が変わったときだけ作り直す
     */
    let arcsFor: unknown = null;
    const publishArcs = () => {
      const key = allRings.map((r) => projectionFor(r));
      if (Array.isArray(arcsFor) && arcsFor.every((p, i) => p === key[i])) return;
      arcsFor = key;
      const geneArcs: string[] = [];
      const gaps: string[] = [];
      for (const r of allRings) {
        const proj = projectionFor(r);
        for (const g of genes.all(r.repliconId))
          if (g.origin !== "neighbor" && g.position) {
            const a = proj.arcOf(g.position);
            geneArcs.push(`${g.id}:${a.end - a.start}`);
          }
        for (const c of proj.compressed) {
          const a = proj.arcOf(c);
          const bp = ((((c.end - c.start) % r.length!) + r.length!) % r.length!) + 1;
          gaps.push(`${r.repliconId},${bp},${a.end - a.start}`);
        }
      }
      canvas.dataset.geneArcs = geneArcs.join(";");
      canvas.dataset.gaps = gaps.join(";");
    };
    /** 描く前に: 混ぜている途中なら、そのコマの変換を入れる(と、遺伝子の視点ならカメラを合わせる) */
    const stepBlend = () => {
      if (!blend) return;
      const raw = Math.min(1, (performance.now() - blend.t0) / EMPHASIS_MS);
      // 始めと終わりをゆっくり
      const t = raw < 0.5 ? 2 * raw * raw : 1 - 2 * (1 - raw) * (1 - raw);
      const { from, to, anchor } = blend;
      if (raw >= 1) {
        blend = null;
        setProjections(projTarget);
        delete canvas.dataset.emphasisAnimating;
      } else {
        setProjections(new Map([...to].map(([id, p]) => [id, blendProjection(from.get(id) ?? p, p, t)] as const)));
        frame = requestAnimationFrame(draw);
      }
      if (anchor && !canvas.dataset.animating) keepGene(anchor);
    };
    /** 遺伝子 geneId を、画面の screen の位置・sizePx の大きさに保つカメラにする */
    const keepGene = (anchor: { geneId: string; screen: Point; sizePx: number }) => {
      const now = geneOnScreen(anchor.geneId);
      if (!now || now.sizePx <= 0) return;
      const g = genes.findById(anchor.geneId)!;
      const ring = ringOf(g.repliconId)!;
      const k = Math.min(
        fitK * ZOOM_RANGE.max,
        Math.max(fitK * ZOOM_RANGE.min, (camera.k * anchor.sizePx) / now.sizePx),
      );
      const arc = projectionFor(ring).arcOf(g.position!);
      const world = worldTrack(ring).point(arc.mid, ring.r);
      setCamera({ k, x: anchor.screen.x - world.x * k, y: anchor.screen.y - world.y * k });
    };
    /** 行き先の変換の表で計算する(寄る先のカメラ。混ぜている途中でも、終わったときの位置へ寄る) */
    const withTarget = <T,>(fn: () => T): T => {
      if (!blend) return fn();
      const now = currentTable();
      setProjections(projTarget);
      try {
        return fn();
      } finally {
        setProjections(now);
      }
    };
    emphasisRef.current = (on) => {
      emphasis = on;
      refreshEmphasis();
    };
    /** 探して寄り終えたら、目盛りのまわりに輪を1回広げて消す(約 0.8秒。SPEC.md 4章) */
    const PULSE_MS = 800;
    const drawPulse = (ctx: CanvasRenderingContext2D) => {
      if (pulseWaiting && !canvas.dataset.animating) {
        pulse = { geneId: pulseWaiting, t0: performance.now() };
        pulseWaiting = null;
      }
      if (!pulse) return;
      const t = (performance.now() - pulse.t0) / PULSE_MS;
      const m = info.marks.find((x) => x.geneId === pulse!.geneId);
      if (t >= 1 || !m) {
        pulse = null;
        delete canvas.dataset.pulse;
        return;
      }
      const mid = (m.a0 + m.a1) / 2;
      const r = (m.r0 + m.r1) / 2;
      const p = markTrack(m).point(mid, r);
      ctx.save();
      ctx.globalAlpha = 1 - t;
      ctx.strokeStyle = "#2563eb";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 8 + 40 * t, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      canvas.dataset.pulse = pulse.geneId;
      schedule();
    };

    const behavior: ZoomBehavior<HTMLCanvasElement, unknown> = zoom<HTMLCanvasElement, unknown>()
      .on("zoom", (e) => {
        camera = { x: e.transform.x, y: e.transform.y, k: e.transform.k };
        schedule();
      })
      // 手で引いたズームが終わったら、境目を越えたかを調べる(Q-20。アニメーションには sourceEvent がない)。
      // 倍率が下がった操作だけ(パンや、寄るアニメーションを止めただけのドラッグでは変えない)
      .on("start", (e: { sourceEvent: unknown }) => {
        if (e.sourceEvent) gestureStartK = camera.k;
      })
      .on("end", (e: { sourceEvent: unknown }) => {
        if (e.sourceEvent && camera.k < gestureStartK * 0.999) checkZoomOut();
        gestureStartK = Infinity;
      });
    const sel = select(canvas);
    sel.call(behavior);
    const setCamera = (c: Camera) => behavior.transform(sel, zoomIdentity.translate(c.x, c.y).scale(c.k));

    const resize = () => {
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (width === 0 || height === 0) return;
      // 大きさが変わっていなければ何もしない。ResizeObserver は監視を始めた直後にも1回呼ぶので、
      // ここでカメラを置き直すと、URL から開いたときの寄るアニメーションが止まってしまう
      if (fitted && width === size.width && height === size.height) return;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      const prevCenter = size.width ? screenToWorld(camera, { x: size.width / 2, y: size.height / 2 }) : null;
      // カメラが注目点の視点のまま(手で動かしていない)か。古い大きさで比べる(SPEC.md 4章、2026-12-08)
      const atFocusView = fitted && size.width > 0 && sameCamera(camera, clampCamera(viewFor(focus)));
      size = { width, height };
      fitK = listView().k;
      behavior
        .scaleExtent([fitK * ZOOM_RANGE.min, fitK * ZOOM_RANGE.max])
        // 一覧の外に大きく迷い出ないように。余白は一覧の幅の2倍を上下左右に同じだけ足す
        // (縦長のスマートフォンの画面でも、上下にパンできるように)
        .translateExtent([
          [world.x - margin, world.y - margin],
          [world.x + world.width + margin, world.y + world.height + margin],
        ]);
      if (!fitted || !prevCenter) {
        fitted = true;
        setCamera(listView());
        // URL から開いたとき: 一覧から目的の視点へ短いアニメーションで寄る(SPEC.md 4章)
        if (focus.kind !== "list") animateTo(viewFor(focus));
        if (initial.geneNotFound) resolveMissingGene();
      } else if (canvas.dataset.animating) {
        // 寄っている途中で大きさが変わったら、新しい大きさでの注目点の視点へ寄り直す
        animateTo(viewFor(focus));
      } else if (atFocusView) {
        // 注目点の視点のままなら、新しい大きさでの注目点の視点に置き直す(読み込み直したときと同じ。
        // 画面を回す・幅を変えるときに、古い大きさの倍率のまま一覧がはみ出さないように)
        setCamera(clampCamera(viewFor(focus)));
      } else {
        // 画面の中心にあった場所を、新しい画面の中心に保つ
        setCamera({ k: camera.k, x: width / 2 - prevCenter.x * camera.k, y: height / 2 - prevCenter.y * camera.k });
      }
      draw();
    };

    // ---- 注目点(一覧 → 株 → 遺伝子)と、そのカメラ(DESIGN.md 4.3) ----
    const bacteriumOf = (strainId: string) => bacteria.find((b) => b.strainId === strainId);
    const ringOf = (repliconId: string) =>
      bacteria.flatMap((b) => b.rings).find((r) => r.repliconId === repliconId && r.length !== null);
    const viewFor = (f: Focus): Camera => {
      if (f.kind === "strain" || f.kind === "gene") {
        const b = bacteriumOf(f.strainId);
        if (f.kind === "gene") {
          const g = genes.findById(f.geneId);
          const ring = g && ringOf(g.repliconId);
          // 詳細パネルが覆う分を除いた部分の中心に置く
          if (g?.position && ring) return viewForGene(ring, g.position, size, panelInsets(size));
        }
        if (b) return viewForStrain(b, size);
      }
      return listView();
    };
    // 倍率をズームの範囲に収める(画面の中心に来る場所は変えない)
    const clampCamera = (c: Camera): Camera => {
      const k = Math.min(fitK * ZOOM_RANGE.max, Math.max(fitK * ZOOM_RANGE.min, c.k));
      if (k === c.k) return c;
      const center = screenToWorld(c, { x: size.width / 2, y: size.height / 2 });
      return { k, x: size.width / 2 - center.x * k, y: size.height / 2 - center.y * k };
    };
    const animateTo = (target: Camera) => {
      const t = clampCamera(target);
      const transform = zoomIdentity.translate(t.x, t.y).scale(t.k);
      sel.interrupt();
      if (reducedMotion() || size.width === 0) {
        delete canvas.dataset.animating;
        behavior.transform(sel, transform);
        return;
      }
      // interpolateZoom(対数スケールの補間)のすすめる長さを、範囲に収める
      const view = (c: Camera): [number, number, number] => {
        const center = screenToWorld(c, { x: size.width / 2, y: size.height / 2 });
        return [center.x, center.y, size.width / c.k];
      };
      const ms = interpolateZoom(view(camera), view(t)).duration;
      const duration = Math.min(ANIMATION_MS.max, Math.max(ANIMATION_MS.min, ms));
      canvas.dataset.animating = "true";
      sel
        .transition()
        .duration(duration)
        .call(behavior.transform, transform)
        .on("end interrupt", () => {
          delete canvas.dataset.animating;
        });
    };

    /** 開いたときの URL のクエリ(見つからない遺伝子は、このあと株の URL に直すので、先に覚えておく) */
    const initialSearch = window.location.search;
    const initial = queryToFocus(initialSearch, focusCtx);
    let focus: Focus = initial.focus;
    /** 注目点と、選んだタグ(P5-1b。一覧でも残す)の URL。tags の値は英字と - と , だけなので、そのまま入れる */
    const urlFor = (f: Focus) => {
      const q = focusToQuery(f, focusCtx);
      const tags = tagParam ? `tags=${tagParam}${tagModeParam ? `&tagmode=${tagModeParam}` : ""}` : "";
      const query = q && tags ? `${q}&${tags}` : q || (tags ? `?${tags}` : "");
      return `${window.location.pathname}${query}${window.location.hash}`;
    };
    const prevState = window.history.state as HistoryState | null;
    let depth = typeof prevState?.projectcDepth === "number" ? prevState.projectcDepth : 0;
    window.history.replaceState({ ...prevState, projectcDepth: depth } satisfies HistoryState, "", urlFor(focus));
    /** 今の履歴の項目の、1つ下の注目点 */
    const prevKey = () => (window.history.state as HistoryState | null)?.projectcPrev;
    const publishFocus = () => {
      canvas.dataset.focus = focusKey(focus);
      setFocusUi(focus);
      const shown =
        panelOpen && focus.kind === "gene"
          ? (genes.findById(focus.geneId) ?? null)
          : preview
            ? (genes.findById(preview) ?? null)
            : null;
      setPanelGene(shown);
      setPanelPreview(shown !== null && focus.kind !== "gene");
      document.body.classList.toggle("panel-open", shown !== null);
    };
    panelOpen = focus.kind === "gene";
    publishFocus();

    /** 注目点を変える、ただ1つの入口(クリック・「戻る」・URL。Q-14 の「次の菌へ」もここを通す) */
    const go = (next: Focus, history: "push" | "replace" | "none", moveCamera = true) => {
      if (history === "push" && !sameFocus(next, focus)) {
        depth += 1;
        window.history.pushState(
          { projectcDepth: depth, projectcPrev: focusKey(focus) } satisfies HistoryState,
          "",
          urlFor(next),
        );
      } else if (history === "replace") {
        window.history.replaceState(
          { projectcDepth: depth, projectcPrev: prevKey() } satisfies HistoryState,
          "",
          urlFor(next),
        );
      }
      const prevStrain = focus.kind === "list" ? null : focus.strainId;
      focus = next;
      // 絞り込んだまま別の株へ移ったとき、その株にヒットがなければ知らせる(F-05)
      if (
        next.kind !== "list" &&
        next.strainId !== prevStrain &&
        (filter !== null || search !== null) &&
        !tooManyOnMap &&
        strainHits(next.strainId).length === 0
      )
        show({ x: size.width / 2, y: MESSAGE_Y }, noHitsText(next.strainId));
      // 遺伝子にフォーカスしたら(同じ遺伝子をもう一度押したときも)詳細パネルを開く。株・一覧では閉じる。下見は閉じる
      panelOpen = next.kind === "gene";
      preview = null;
      pulseWaiting = null;
      pulse = null;
      publishFocus();
      // 遺伝子強調モード: 注目中の遺伝子が変わったら対象を変える。寄る先は新しい縮め方で計算する
      refreshEmphasis(false);
      if (moveCamera) animateTo(withTarget(() => viewFor(next)));
      schedule();
    };

    /**
     * URL の遺伝子が初期データになかったとき: その株の周辺の遺伝子のファイルを読んでから探し直す(SPEC.md 7章)。
     * 見つかれば寄り(URL はその株でよく使う番号に直す。履歴は増やさない)、なければ「見つかりませんでした」。
     * 周辺の遺伝子で見つかればすぐ開き、見つからないときだけ訪問者の追加を読み終えるのを待つ
     * (保存先が答えないときに 8 秒待たせないため。docs/RELEASE_CHECKLIST.md A4)
     */
    const resolveMissingGene = () => {
      const start = focus;
      const strain = start.kind === "list" ? undefined : strains.find((s) => s.id === start.strainId);
      const notFound = () => show({ x: size.width / 2, y: MESSAGE_Y }, GENE_NOT_FOUND_MESSAGE);
      if (!strain) return notFound();
      /** 探し直す。見つかれば寄って true。待っている間にほかへ移っていたら何もせず true */
      const retry = () => {
        if (!sameFocus(focus, start)) return true;
        const again = queryToFocus(initialSearch, focusCtx);
        if (again.geneNotFound) return false;
        go(again.focus, "replace");
        return true;
      };
      void Promise.all(strain.replicons.map((r) => neighbors.ensure(r.id))).then(() => {
        if (retry()) return;
        // 訪問者の追加分(URL は id)は、読み終えるのを待ってからもう一度探す
        void visitorsReady.then(() => {
          if (!retry()) notFound();
        });
      });
    };

    // ---- 引いたときの注目点(Q-20 案B。SPEC.md 4章、DESIGN.md 4.3) ----
    /** 履歴を1つ戻したときの popstate では、注目点だけ合わせてカメラを動かさない */
    let skipCameraOnPop = false;
    const zoomMeasure: ZoomOutMeasure = {
      geneBpPerPx: (id) => {
        const g = genes.findById(id);
        const ring = g && ringOf(g.repliconId);
        return ring?.length
          ? ringBpPerPx({ length: ring.length, repliconId: ring.repliconId }, ring.r * camera.k)
          : null;
      },
      strainRatio: (id) => {
        const b = bacteriumOf(id);
        return b ? camera.k / viewForStrain(b, size).k : null;
      },
    };
    /** 境目を越えていたら、1段だけ親へ戻す(戻したあとにもう一度調べるので、一気に引けば2段戻る) */
    const checkZoomOut = () => {
      if (skipCameraOnPop || size.width === 0) return;
      const up = zoomOutStep(focus, zoomMeasure);
      if (!up) return;
      if (depth > 0 && prevKey() === focusKey(up)) {
        // 積んだ履歴の1つ下が戻す先なら、履歴を戻す(ブラウザの「戻る」がもう1つ上の段へ正しく行く)
        skipCameraOnPop = true;
        window.history.back();
        return;
      }
      go(up, "replace", false);
      checkZoomOut();
    };
    /** 開いているタグの一覧が、地図(キャンバス)を覆う分 */
    const tagPanelInsets = () => {
      // お気に入りの窓も同じ場所に出る(片方だけ開く)
      const panel =
        (tagPanelRef.current.open ? document.getElementById(TAG_PANEL_ID) : null) ??
        (favPanelRef.current.open ? document.getElementById(FAVORITES_PANEL_ID) : null);
      if (!panel) return {};
      const p = panel.getBoundingClientRect();
      const c = canvas.getBoundingClientRect();
      return insetsAvoiding(
        { left: p.left - c.left, top: p.top - c.top, right: p.right - c.left, bottom: p.bottom - c.top },
        size,
      );
    };
    /** その株の、絞り込みのヒット(位置のある遺伝子)。DNA 分子ごと */
    const strainHitsByRing = (strainId: string) =>
      (bacteriumOf(strainId)?.rings ?? [])
        .filter((r) => r.present && r.length !== null)
        .map((ring) => ({ ring, hits: placedHits(genes.all(ring.repliconId), filter, search) }))
        .filter((x) => x.hits.length > 0);
    const strainHits = (strainId: string) => strainHitsByRing(strainId).flatMap((x) => x.hits);
    /** 該当なしの文: AND でタグだけでも0件なら、タグを外すか OR にする案内(SPEC.md 4章 F-05) */
    const noHitsText = (strainId: string) =>
      tagAndActive &&
      (bacteriumOf(strainId)?.rings ?? []).every(
        (r) => !r.present || r.length === null || placedHits(genes.all(r.repliconId), filter, null).length === 0,
      )
        ? NO_HITS_AND_MESSAGE
        : NO_HITS_MESSAGE;
    /**
     * 絞り込みを変えたとき(F-05。SPEC.md 4章): 株の視点なら、ヒットに合わせて寄る
     * (1本の環なら最小の弧、2本以上なら株の視点)。注目点と URL は変えない。遺伝子の視点ではカメラを動かさない。
     */
    displayRef.current = (mode) => {
      display = mode;
      schedule();
    };
    /** 探す文字の絞り込み(F-08)。表示の設定なので、注目点・URL は変えない。入力中はカメラも動かさない */
    searchFilterRef.current = (ids, tooMany, fit) => {
      search = ids;
      tooManyOnMap = tooMany;
      refreshEmphasis();
      schedule();
      if (fit) fitHits();
    };
    searchActiveRef.current = (id) => {
      if (searchActive === id) return;
      searchActive = id;
      schedule();
    };
    filterRef.current = (ids, fit, andActive) => {
      filter = ids;
      tagAndActive = andActive;
      refreshEmphasis();
      schedule();
      if (fit) fitHits();
    };
    tagUrlRef.current = (selected, mode) => {
      tagParam = tagsToQueryValue(selected);
      tagModeParam = tagModeToQueryValue(mode, selected);
      const url = urlFor(focus);
      if (url !== `${window.location.pathname}${window.location.search}${window.location.hash}`)
        window.history.replaceState(window.history.state, "", url);
    };
    fitHitsRef.current = () => fitHits();
    redrawRef.current = () => schedule();
    function fitHits() {
      if (focus.kind === "list") return;
      const b = bacteriumOf(focus.strainId);
      if (!b) return;
      if (tooManyOnMap) return;
      if (filter === null && search === null) {
        if (focus.kind === "strain") animateTo(viewForStrain(b, size, tagPanelInsets()));
        return;
      }
      const byRing = strainHitsByRing(focus.strainId);
      if (byRing.length === 0) return show({ x: size.width / 2, y: MESSAGE_Y }, noHitsText(focus.strainId));
      if (focus.kind !== "strain") return;
      // 開いているタグの一覧に隠れない範囲に収める(F-05 の修正)。狭すぎるときは一覧を閉じて画面全体を使う
      let insets = tagPanelInsets();
      if (tooSmallWithPanel(insets, size)) {
        tagPanelRef.current.close();
        insets = {};
      }
      const only = byRing.length === 1 ? byRing[0]! : null;
      // 遺伝子強調モードでは、新しい縮め方で計算する
      const cam = only
        ? withTarget(() =>
            viewForHits(
              only.ring,
              only.hits.map((g) => g.position),
              size,
              insets,
            ),
          )
        : null;
      animateTo(cam ?? viewForStrain(b, size, insets));
    }
    /** 詳細パネルの ×: 閉じるだけ。カメラも URL も変えない(DESIGN.md 4.3) */
    closePanelRef.current = () => {
      if (preview) closePreview();
      panelOpen = false;
      publishFocus();
    };
    /** 下見を閉じる(パネルの ×・Esc・何もない所を押したとき) */
    const closePreview = () => {
      if (!preview) return false;
      preview = null;
      publishFocus();
      schedule();
      return true;
    };
    /** 下見中の遺伝子へフォーカスする(2回目の押し、または「この遺伝子へ寄る」) */
    const focusPreview = () => {
      const g = preview ? genes.findById(preview) : undefined;
      const s = g && strainOfGene(g, strains);
      if (g && s) go({ kind: "gene", strainId: s.id, geneId: g.id }, "push");
    };
    focusPreviewRef.current = focusPreview;
    /** 探して選んだ遺伝子へフォーカスする(F-08)。株の視点でも下見は挟まない */
    chooseRef.current = (g: Gene) => {
      const s = strainOfGene(g, strains);
      if (!s) return;
      go({ kind: "gene", strainId: s.id, geneId: g.id }, "push");
      if (!reducedMotion()) pulseWaiting = g.id;
    };
    /** 「探す」を初めて開いたら、周辺の遺伝子のファイルをまとめて読む */
    let neighborsAll: Promise<void> | null = null;
    const ensureNeighborsAll = () => {
      if (neighborsAll) return;
      setSearchLoading(true);
      neighborsAll = neighbors.ensureAll().then(() => {
        setSearchLoading(false);
        setSearchVersion((v) => v + 1);
      });
    };
    ensureNeighborsAllRef.current = ensureNeighborsAll;
    openSearchRef.current = () => {
      setSearchOpen(true);
      queryAtOpenRef.current = searchQueryRef.current;
      ensureNeighborsAll();
    };
    /** 画面の「戻る」ボタンと Esc: ブラウザの「戻る」と同じ。積んだ履歴がなければ、親へ置き換える */
    const back = () => {
      if (focus.kind === "list") return;
      if (depth > 0) window.history.back();
      else go(parentFocus(focus), "replace");
    };
    backRef.current = back;
    /** 隣の菌へ(Q-14。SPEC.md 4章): 株の視点のときだけ。横の移動なので履歴は増やさず置き換える */
    const step = (dir: -1 | 1) => {
      if (focus.kind !== "strain") return;
      const next = adjacentStrain(focus.strainId, strains, dir);
      if (next) go({ kind: "strain", strainId: next.id }, "replace");
    };
    stepRef.current = step;
    const onPopState = (e: PopStateEvent) => {
      const st = e.state as HistoryState | null;
      depth = typeof st?.projectcDepth === "number" ? st.projectcDepth : 0;
      const keep = skipCameraOnPop;
      skipCameraOnPop = false;
      go(queryToFocus(window.location.search, focusCtx).focus, "none", !keep);
      // 履歴の項目の URL は、積んだときのタグのまま。いまのタグに書き直す(タグは「戻る」でも残す)
      // (tagmode は、タグが2つ以上の AND のときだけ値があるので、その値のまま書き直す)
      tagUrlRef.current(tagsFromQuery(tagParam ? `?tags=${tagParam}` : ""), tagModeParam === "and" ? "and" : "or");
      if (keep) checkZoomOut();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        // 「このサイトについて」「出典とライセンス」の窓(<dialog>)が開いていれば、ブラウザが窓だけを閉じる。地図は動かさない
        if (document.querySelector("dialog[open]")) return;
        // タグの一覧が開いていれば、まず閉じる
        // 「探す」の窓 → 名前の選択肢 → お気に入りの窓 → タグの一覧 → 遺伝子の下見 → 「戻る」の順(DESIGN.md 4.6.6)
        if (searchRef.current.open) searchRef.current.close();
        else if (displayMenuRef.current.open) displayMenuRef.current.close();
        else if (favPanelRef.current.open) favPanelRef.current.close();
        else if (tagPanelRef.current.open) tagPanelRef.current.close();
        else if (!closePreview()) back();
      } else if (e.key === "/" && !e.altKey && !e.ctrlKey && !e.metaKey && !isTextInput(e.target)) {
        // 「/」で「探す」を開く(パソコン。文字の入力中は除く)
        e.preventDefault();
        openSearchRef.current();
      } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        // Alt+← はブラウザの「戻る」。押しっぱなしの連続入力と、文字の入力中は使わない
        if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.repeat || isTextInput(e.target)) return;
        if (focus.kind !== "strain") return;
        e.preventDefault();
        step(e.key === "ArrowLeft" ? -1 : 1);
      }
    };

    // ---- 押したとき(DESIGN.md 4.3) ----
    let hideTimer = 0;
    let hoveredPlaceholder: string | null = null;
    const show = (p: Point, text: string) => {
      setMessage({ x: p.x, y: p.y, key: Date.now(), text });
      window.clearTimeout(hideTimer);
      hideTimer = window.setTimeout(() => setMessage(null), MESSAGE_MS);
    };
    const local = (e: { clientX: number; clientY: number }): Point => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const bodyAt = (p: Point) => bacteriumAt(bacteria, screenToWorld(camera, p));
    /** 体を押したら株へ寄るか(すでに株の視点より大きく寄っているときは寄らない) */
    const strainClickable = (b: BacteriumLayout) =>
      b.available && camera.k <= viewForStrain(b, size).k * STRAIN_CLICK_MAX_RATIO;
    /**
     * 下見で選んだ遺伝子(目盛りとラベル)が、詳細パネルやタグの一覧に隠れるときだけ、倍率を変えずに
     * 最小限ずらす(SPEC.md 3章)。ラベルは、画面の端で短くする前の幅で見積もる。注目点・URL は変えない
     */
    const revealPreview = (l: DrawnLabel) => {
      const right = l.box.x >= l.ringCenter.x - 0.5;
      const box = { ...l.box, width: l.fullWidth, x: right ? l.box.x : l.box.x + l.box.width - l.fullWidth };
      const { dx, dy } = revealShift(l.tick, box, size, mergeInsets(panelInsets(size), tagPanelInsets()));
      if (dx !== 0 || dy !== 0) animateTo({ k: camera.k, x: camera.x + dx, y: camera.y + dy });
    };
    /** 1つの遺伝子を押した(ラベルか目盛り): 株の視点は1回目が下見、同じ遺伝子の2回目でフォーカス(SPEC.md 3章)。遺伝子の視点は1回で移る */
    const pressGeneId = (geneId: string, l: DrawnLabel | undefined, m?: DrawnMark) => {
      const g = genes.findById(geneId);
      const s = g && strainOfGene(g, strains);
      if (!g || !s) return;
      if (focus.kind === "strain" && preview !== g.id) {
        preview = g.id;
        publishFocus();
        schedule();
        if (l) revealPreview(l);
        else if (m) revealMark(m);
        return;
      }
      go({ kind: "gene", strainId: s.id, geneId: g.id }, "push");
    };
    /** 目盛りを押したときの下見のずらし: その遺伝子だけのラベルがあればそれで、なければ目盛りだけで見る */
    const revealMark = (m: DrawnMark) => {
      const mid = (m.a0 + m.a1) / 2;
      const tick = markTrack(m).point(mid, m.r1);
      const { dx, dy } = revealShift(
        tick,
        { x: tick.x, y: tick.y, width: 0, height: 0 },
        size,
        mergeInsets(panelInsets(size), tagPanelInsets()),
      );
      if (dx !== 0 || dy !== 0) animateTo({ k: camera.k, x: camera.x + dx, y: camera.y + dy });
    };
    const pressMark = (m: DrawnMark) =>
      pressGeneId(
        m.geneId,
        info.labels.find((l) => l.geneIds.length === 1 && l.geneIds[0] === m.geneId),
        m,
      );
    /** 押した点の目盛り・帯(指は広め。ラベルは先に調べる) */
    const markHere = (p: Point) =>
      markAt(info.marks, p, lastPointerType === "mouse" ? MARK_HIT_PAD.mouse : MARK_HIT_PAD.touch);
    const pressLabel = (l: DrawnLabel) => {
      if (l.geneIds.length === 1) return pressGeneId(l.geneIds[0]!, l);
      // まとまり(「lac ×3」): URL は変えず、分かれるところまで寄る(DESIGN.md 4.6.2)
      const ring = ringOf(l.repliconId);
      const positions = l.geneIds.flatMap((id) => genes.findById(id)?.position ?? []);
      if (ring && positions.length > 0) animateTo(viewForGroup(ring, positions, size));
    };
    const onClick = (e: MouseEvent) => {
      const p = local(e);
      const label = labelAt(info.labels, p);
      if (label) return pressLabel(label);
      const mark = markHere(p);
      if (mark) return pressMark(mark);
      // ラベル・目盛りでない所(何もない所・菌の体)を押したら、下見を閉じる
      closePreview();
      const b = bodyAt(p);
      if (!b) return;
      if (!b.available) return show(p, PLACEHOLDER_MESSAGE);
      if (strainClickable(b)) go({ kind: "strain", strainId: b.strainId }, "push");
    };
    // ダブルクリック・ダブルタップで2倍(T3)は、何もない所だけ。菌とラベルの上では、1回目の押しで寄る動きと重ねない
    const dblZoom = sel.on("dblclick.zoom");
    sel.on("dblclick.zoom", function (this: HTMLCanvasElement, event: MouseEvent | TouchEvent, d: unknown) {
      const src = "changedTouches" in event ? event.changedTouches[0] : event;
      if (src) {
        const p = local(src);
        if (labelAt(info.labels, p) || markHere(p) || bodyAt(p)) return;
      }
      // ダブルタップのときも、d3-zoom は touchend をこの処理へ回す(d3-zoom の作り)
      dblZoom?.call(this, event as MouseEvent, d);
    });
    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || e.buttons !== 0) return;
      const p = local(e);
      const label = labelAt(info.labels, p);
      const mark = label ? undefined : markAt(info.marks, p, MARK_HIT_PAD.mouse);
      const b = label || mark ? undefined : bodyAt(p);
      // 準備中の枠: 乗せたらメッセージ(T3)
      if (b && !b.available && hoveredPlaceholder !== b.strainId) show(p, PLACEHOLDER_MESSAGE);
      hoveredPlaceholder = b && !b.available ? b.strainId : null;
      // 押せる手応え(Q-16): 指のカーソルと、少し濃くする
      const next = {
        strainId: b && strainClickable(b) ? b.strainId : null,
        labelKey: label?.key ?? null,
        geneId: mark?.geneId ?? null,
      };
      canvas.style.cursor = next.strainId || next.labelKey || next.geneId ? "pointer" : "";
      if (next.strainId !== hover.strainId || next.labelKey !== hover.labelKey || next.geneId !== hover.geneId) {
        hover = next;
        schedule();
      }
    };
    const onPointerLeave = () => {
      if (hover.strainId || hover.labelKey || hover.geneId) {
        hover = { strainId: null, labelKey: null, geneId: null };
        schedule();
      }
    };
    canvas.addEventListener("pointerdown", onPointerDown, true);
    canvas.addEventListener("click", onClick);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerleave", onPointerLeave);
    window.addEventListener("popstate", onPopState);
    window.addEventListener("keydown", onKeyDown);

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();
    return () => {
      disposed = true;
      observer.disconnect();
      sel.interrupt();
      sel.on(".zoom", null);
      canvas.removeEventListener("pointerdown", onPointerDown, true);
      canvas.removeEventListener("click", onClick);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerleave", onPointerLeave);
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("keydown", onKeyDown);
      window.clearTimeout(hideTimer);
      document.body.classList.remove("panel-open");
      setProjections(null);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [bacteria, strains, genes, tagIndex]);

  useEffect(() => {
    if (canvasRef.current) canvasRef.current.dataset.visitors = visitorStatus;
  }, [visitorStatus]);
  // お気に入り(F-11)を地図へ(地図を作ったあと。保存が変わるたび)
  useEffect(() => {
    favoritesRef.current(personal);
  }, [personal, bacteria, strains, genes, tagIndex]);

  searchQueryRef.current = searchQuery;
  /** 窓を閉じる。候補を選ばずに閉じ、文字が開いたときから変わっていれば、タグを変えたときと同じく寄る */
  const closeSearch = (chosen: boolean) => {
    setSearchOpen(false);
    if (!chosen && searchQuery !== queryAtOpenRef.current) fitHitsRef.current();
  };
  searchRef.current = { open: searchOpen, close: () => closeSearch(false) };
  tagPanelRef.current = { open: tagPanelOpen && focusUi.kind !== "list", close: () => setTagPanelOpen(false) };
  favPanelRef.current = { open: favPanelOpen, close: () => setFavPanelOpen(false) };
  // タグの一覧・名前の選択肢を開け閉めしたら、描いた後の部品の矩形でラベルを置き直す
  // (開いたままのシートにヒットの名前が重ならないように。P5-1b の確認で分かった)
  useEffect(() => {
    redrawRef.current();
  }, [tagPanelOpen, displayMenuOpen, favPanelOpen]);
  displayMenuRef.current = {
    open: displayMenuOpen && focusUi.kind !== "list",
    close: () => setDisplayMenuOpen(false),
  };
  const changeEmphasis = (on: boolean) => {
    setEmphasized(on);
    emphasisRef.current(on);
  };
  const changeDisplay = (mode: DisplayMode) => {
    setDisplayMode(mode);
    displayRef.current(mode);
  };
  const changeTags = (next: ReadonlySet<string>) => {
    setSelectedTags(next);
    tagFitPendingRef.current = true;
    tagUrlRef.current(next, tagMode);
  };
  const changeTagMode = (mode: TagMode) => {
    setTagMode(mode);
    tagFitPendingRef.current = true;
    tagUrlRef.current(selectedTags, mode);
  };
  const viewStrain = focusUi.kind === "list" ? undefined : strains.find((s) => s.id === focusUi.strainId);
  const strainGenes = viewStrain ? viewStrain.replicons.flatMap((r) => (r.present ? genes.all(r.id) : [])) : [];
  // タグの索引(P5-1b。DESIGN.md 7.11): 一覧を初めて開いたとき・タグを選んでいるときに、今の株から読み、続けてほかの株を読む
  const tagsWanted = selectedTags.size > 0 || (tagPanelOpen && focusUi.kind !== "list");
  const tagStrainId = viewStrain?.id ?? null;
  useEffect(() => {
    if (!tagsWanted) return;
    let alive = true;
    const others = () =>
      void Promise.all(strains.filter((s) => s.available).map((s) => tagDataRef.current(s.id))).then(() => {});
    if (!tagStrainId) {
      others();
      return;
    }
    void tagDataRef.current(tagStrainId).then(() => {
      if (alive) setTagReady((r) => (r.has(tagStrainId) ? r : new Set([...r, tagStrainId])));
      others();
    });
    return () => {
      alive = false;
    };
  }, [tagsWanted, tagStrainId, strains]);
  /** 今見ている株のタグの索引を読んでいる途中か */
  const tagLoading = tagsWanted && tagStrainId !== null && !tagReady.has(tagStrainId);
  /** お気に入り(F-11): 株ごとの件数と、キーの集まり */
  const favCounts = useMemo(() => countByStrain(personal), [personal]);
  const favKeys = useMemo(() => new Set(personal.items.keys()), [personal]);
  const favCountHere = viewStrain ? (favCounts.get(viewStrain.id) ?? 0) : 0;
  const tagList: TagCount[] = viewStrain
    ? withFavoritesTag(
        buildTagList(
          tagIndex.get(viewStrain.id),
          strainGenes.filter((g) => g.origin === "visitor"),
          selectedTags,
        ),
        favCountHere,
        selectedTags,
      )
    : [];
  /** タグの組み合わせが AND で効いているか(タグが2つ以上) */
  const tagAndActive = tagMode === "and" && selectedTags.size > 1;
  /** 選んだタグに当てはまる遺伝子の id(全部の株。null なら絞り込みなし) */
  const tagHits = useMemo(() => {
    if (selectedTags.size === 0) return null;
    const strainOf = new Map(strains.flatMap((s) => s.replicons.map((r) => [r.id, s.id] as const)));
    const all = strains
      .filter((s) => s.available)
      .flatMap((s) => s.replicons.filter((r) => r.present).flatMap((r) => genes.all(r.id)));
    // 「お気に入り」タグ(F-11): ほかのタグと同じ決まり。訪問者の追加は今は対象外(Q-38)
    const favTag = selectedTags.has(FAVORITES_TAG.id);
    const tagsOf = (g: Gene) => {
      const sid = strainOf.get(g.repliconId) ?? "";
      const base = tagsOfGene(g, tagIndex.get(sid));
      return favTag && g.origin !== "visitor" && g.locusTag && favKeys.has(favoriteKey(sid, g.locusTag))
        ? [...base, FAVORITES_TAG.id]
        : base;
    };
    return tagHitIds(all, selectedTags, tagsOf, tagMode);
    // tagVersion: 索引・周辺の遺伝子を読んだら数え直す。searchVersion: 訪問者の追加を読んだら
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTags, tagMode, strains, genes, tagIndex, tagVersion, searchVersion, favKeys]);
  useEffect(() => {
    // 寄るのは、株の視点・遺伝子の視点で、その株の索引と周辺の遺伝子を読み終えてから(読む途中のヒットで寄らない)。
    // URL の tags で一覧を開いたときは、株へ移って読み終えたときに寄る
    const ready = tagStrainId !== null && tagReady.has(tagStrainId);
    const fit = tagFitPendingRef.current && ready;
    if (fit) tagFitPendingRef.current = false;
    filterRef.current(tagHits, fit, tagAndActive);
  }, [tagHits, tagReady, tagStrainId, tagAndActive]);

  const names = new Map(strains.map((s) => [s.id, s.displayName]));
  /** 自分のメモ(F-12。Q-39): 遺伝子の id → 正規化したメモ。周辺の遺伝子を読んだら作り直す */
  const memoIndex = useMemo(() => {
    const sets = new Map(strains.map((st) => [st.id, new Set(st.replicons.map((r) => r.id))] as const));
    const pairs: [string, string][] = [];
    for (const f of personal.items.values()) {
      if (f.memo.trim() === "") continue;
      const set = sets.get(f.strainId);
      const g = set ? genes.findByLocusTag(f.locusTag, set) : undefined;
      if (g && g.origin !== "visitor") pairs.push([g.id, f.memo]);
    }
    return pairs.length > 0 ? normalizeMemos(pairs) : undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [personal, strains, genes, searchVersion, tagVersion]);
  /** 探す元: 株の一覧の順・DNA 分子の順・ゲノム上の順(F-08)。周辺の遺伝子は読み終えたら入る */
  const runSearch = useCallback(
    (q: string) => {
      const t0 = performance.now();
      const result = searchGenes(
        [...strains]
          .filter((s) => s.available)
          .sort((a, b) => a.displayOrder - b.displayOrder)
          .flatMap((s) => s.replicons.filter((r) => r.present).flatMap((r) => genes.all(r.id))),
        q,
        SEARCH_LIMIT,
        memoIndex,
      );
      // 性能の測定用(npm run perf。docs/PERFORMANCE.md)
      if (q.trim() !== "") performance.measure(SEARCH_MEASURE, { start: t0, end: performance.now() });
      return result;
    },
    [strains, genes, memoIndex],
  );
  // 探す文字の絞り込み(F-08): 当てはまるもの(2株)。周辺の遺伝子を読み終えたら計算し直す
  const searchPool = useMemo(
    () =>
      [...strains]
        .filter((s) => s.available)
        .flatMap((s) => s.replicons.filter((r) => r.present).flatMap((r) => genes.all(r.id))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [strains, genes, searchVersion],
  );
  const searchMatches = useMemo(
    () => matchIds(searchPool, searchQuery, memoIndex),
    [searchPool, searchQuery, memoIndex],
  );
  /** タグと合わせたヒットの数(2株の合計) */
  const searchTotal = searchMatches ? placedHits(searchPool, tagHits, searchMatches).length : 0;
  const searchTooMany = !!searchMatches && searchTotal > SEARCH_SHOW_LIMIT && searchForced !== searchQuery;
  const searchShown = useMemo(
    () => (searchMatches ? (searchTooMany ? new Set<string>() : searchMatches) : null),
    [searchMatches, searchTooMany],
  );
  useEffect(() => {
    const fit = fitPendingRef.current;
    fitPendingRef.current = false;
    searchFilterRef.current(searchShown, searchTooMany, fit);
  }, [searchShown, searchTooMany]);
  const hitCount = placedHits(strainGenes, tagHits, searchShown).length;
  /** AND で、今見ている株にタグだけでも当てはまる遺伝子がない(索引を読み終えてから。一覧の中の案内) */
  const tagAndEmpty = tagAndActive && !tagLoading && placedHits(strainGenes, tagHits, null).length === 0;
  /** 候補の行の「タグの外」: タグで絞り込み中に、タグのヒットでない遺伝子 */
  const outsideTags = tagHits ? (g: Gene) => !tagHits.has(g.id) : null;
  const clearSearch = () => {
    fitPendingRef.current = true;
    setSearchQuery("");
  };
  const describeCandidate = (g: Gene): CandidateText => {
    const s = strainOfGene(g, strains);
    const r = s?.replicons.find((x) => x.id === g.repliconId);
    const secondary =
      g.origin === "neighbor"
        ? "周辺の遺伝子"
        : displayMode === "symbol"
          ? g.proteinName
          : labelText(g, displayMode) !== g.symbol
            ? labelText(g, displayMode)
            : g.proteinName;
    return { secondary, place: `${s?.strainName ?? s?.displayName ?? ""}・${r?.name ?? ""}` };
  };
  const changeSearchOpen = (open: boolean, chosen = false) => (open ? openSearchRef.current() : closeSearch(chosen));
  const parent = parentFocus(focusUi);
  const backLabel = parent.kind === "strain" ? (names.get(parent.strainId) ?? parent.strainId) : "一覧";
  const strainNav =
    focusUi.kind === "strain"
      ? ([-1, 1] as const).map((dir) => ({ dir, to: adjacentStrain(focusUi.strainId, strains, dir) }))
      : null;
  const panelStrain = panelGene
    ? strains.find((s) => s.replicons.some((r) => r.id === panelGene.repliconId))
    : undefined;
  const panelReplicon = panelStrain?.replicons.find((r) => r.id === panelGene?.repliconId);
  // 周辺の遺伝子の詳細(全遺伝子の詳細。SPEC.md 7章): パネルを開いたときに保存先から1件だけ読む
  const panelAnnotationLoader = useMemo(() => {
    const cfg = supabaseConfig();
    const strainId = panelStrain?.id;
    // 周辺の遺伝子と初期データ(番号がある遺伝子)で同じ詳細を読む。訪問者の追加は保存先が別(SPEC.md 4章 F-03)
    const tag = panelGene && panelGene.origin !== "visitor" ? panelGene.locusTag : null;
    return cfg && strainId && tag ? () => fetchAnnotationRows(cfg, strainId, tag) : undefined;
  }, [panelGene, panelStrain]);

  // ---- 遺伝子を追加・補足する(タスク6-1。SPEC.md 6章) ----
  const openSubmit = (target: SubmitTarget) => {
    ensureNeighborsAllRef.current();
    setSubmitKey((k) => k + 1);
    setSubmitTarget(target);
  };
  const notesControl = useMemo(() => {
    const cfg = supabaseConfig();
    const strainId = panelStrain?.id;
    const g = panelGene;
    if (!cfg || !strainId || !g) return undefined;
    // 宛先は番号のある遺伝子か、訪問者の追加した遺伝子(Q-54)
    const target = g.origin === "visitor" ? { visitorGeneId: g.id } : g.locusTag ? { locusTag: g.locusTag } : null;
    if (!target) return undefined;
    return {
      load: () => fetchVisitorNotes(cfg, strainId, target).then(parseVisitorNotes),
      version: notesVersion,
      onWrite: () => {
        ensureNeighborsAllRef.current();
        setSubmitKey((k) => k + 1);
        setSubmitTarget({ mode: "note", gene: g, strainId });
      },
    };
  }, [panelGene, panelStrain, notesVersion]);
  /** 株の既にある遺伝子の名前・別名・番号(送る前の重なりの確かめ。読み終えた周辺の遺伝子と訪問者の遺伝子を含む) */
  const knownNames = (strainId: string) => {
    const out = new Map<string, Gene>();
    const st = strains.find((x) => x.id === strainId);
    for (const r of st?.replicons.filter((x) => x.present) ?? [])
      for (const g of genes.all(r.id)) {
        const names = [g.symbol, g.locusTag, ...g.synonyms, g.origin !== "neighbor" ? g.alias : null];
        for (const n of names) if (n && nameKey(n) !== "" && !out.has(nameKey(n))) out.set(nameKey(n), g);
      }
    return out;
  };
  const submitTags = useMemo(() => TAG_VOCABULARY.tags.map((t) => t.name).filter((n) => n !== UNCLASSIFIED_TAG), []);

  // ---- お気に入りと自分だけのメモ(F-11・F-12)。保存はブラウザだけ ----
  const nowIso = () => new Date().toISOString();
  const favoriteControl: FavoriteControl | undefined = (() => {
    if (!panelGene || !panelStrain) return undefined;
    const eligible = panelGene.origin !== "visitor" && !!panelGene.locusTag;
    const key = eligible ? favoriteKey(panelStrain.id, panelGene.locusTag!) : "";
    const fav = eligible ? personal.items.get(key) : undefined;
    return {
      eligible,
      on: !!fav,
      memo: fav?.memo ?? "",
      onToggle: () => {
        if (!eligible) return;
        const cur = personalStore.get().items.get(key);
        if (cur) {
          if (
            cur.memo.trim() !== "" &&
            !window.confirm(`${panelGene.symbol} のメモも消えます。お気に入りから外しますか?`)
          )
            return;
          personalStore.update((d) => removeFavorite(d, key));
        } else
          personalStore.update((d) =>
            addFavorite(
              d,
              { strainId: panelStrain.id, locusTag: panelGene.locusTag!, symbol: panelGene.symbol },
              nowIso(),
            ),
          );
      },
      onMemo: (text) => {
        personalStore.update((d) => setMemo(d, key, text, nowIso()));
      },
    };
  })();
  const removeFavoriteItem = (f: Favorite) => {
    const key = favoriteKey(f.strainId, f.locusTag);
    if (
      f.memo.trim() !== "" &&
      !window.confirm(`${f.symbol || f.locusTag} のメモも消えます。お気に入りから外しますか?`)
    )
      return;
    personalStore.update((d) => removeFavorite(d, key));
    setFavNotice(`${f.symbol || f.locusTag} をお気に入りから外しました`);
  };
  const goFavorite = (f: Favorite) => {
    setFavPanelOpen(false);
    const set = new Set(strains.find((st) => st.id === f.strainId)?.replicons.map((r) => r.id) ?? []);
    void tagDataRef.current(f.strainId).then(() => {
      const g = genes.findByLocusTag(f.locusTag, set);
      if (g) chooseRef.current(g);
    });
  };
  const exportFavorites = () => {
    const now = new Date();
    const text = exportDocument(personalStore.get(), now.toISOString());
    const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = exportFileName(now);
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    personalStore.update((d) => markExported(d, now.toISOString()));
    setFavNotice(`書き出しました(${personalStore.get().items.size} 件。ファイル ${exportFileName(now)})`);
  };
  const importFavorites = (file: File) => {
    if (file.size > IMPORT_MAX_BYTES) {
      setFavNotice("ファイルが大きすぎます(2 MB まで)。");
      return;
    }
    void file.text().then((text) => {
      const r = importDocument(personalStore.get(), text, file.size);
      if ("error" in r) {
        setFavNotice(
          r.error === "newer-version"
            ? "新しい版のファイルで、読めませんでした。"
            : "このサイトで書き出したお気に入りのファイルではないため、読めませんでした。",
        );
        return;
      }
      if (!personalStore.update(() => r.data)) return;
      setFavNotice(
        `読み込みました: 追加 ${r.added} 件・更新 ${r.updated} 件・同じ ${r.same} 件${r.skipped > 0 ? `・読めない行 ${r.skipped} 件` : ""}`,
      );
    });
  };
  /** 「★だけ」(SPEC.md 4章): タグを「お気に入り」だけにする近道。もう一度押すと押す前のタグに戻す */
  const favOnly = selectedTags.size === 1 && selectedTags.has(FAVORITES_TAG.id);
  const toggleFavOnly = () => {
    if (favOnly) {
      const prev = favOnlyPrevRef.current;
      favOnlyPrevRef.current = null;
      changeTags(prev && !(prev.size === 1 && prev.has(FAVORITES_TAG.id)) ? prev : new Set());
    } else {
      favOnlyPrevRef.current = selectedTags;
      changeTags(new Set([FAVORITES_TAG.id]));
    }
  };
  const changeFavPanelOpen = (open: boolean) => {
    setFavPanelOpen(open);
    if (open) {
      setTagPanelOpen(false);
      setFavNotice(null);
    }
  };

  return (
    <>
      <div className="mode-bar">
        <EmphasisToggle emphasized={emphasized} onChange={changeEmphasis} />
        <FavoritesButton
          count={personal.items.size}
          dirty={personal.dirty && personal.items.size > 0}
          open={favPanelOpen}
          onOpenChange={changeFavPanelOpen}
        />
      </div>
      <FavoritesPanel
        data={personal}
        problem={personalProblem}
        strains={strains}
        open={favPanelOpen}
        onOpenChange={changeFavPanelOpen}
        onGo={goFavorite}
        onRemove={removeFavoriteItem}
        onExport={exportFavorites}
        onImport={importFavorites}
        notice={favNotice}
      />
      <div className={`top-row${strainNav ? " top-row-with-nav" : ""}`}>
        {focusUi.kind !== "list" && (
          <button
            type="button"
            className="back-button"
            data-testid="back"
            data-map-avoid
            onClick={() => backRef.current()}
          >
            ‹ {backLabel}
          </button>
        )}
        <SearchBox
          open={searchOpen}
          onOpenChange={changeSearchOpen}
          run={runSearch}
          describe={describeCandidate}
          loading={searchLoading}
          version={searchVersion}
          onChoose={(g) => chooseRef.current(g)}
          query={searchQuery}
          onQueryChange={setSearchQuery}
          onActiveChange={(id) => searchActiveRef.current(id)}
          onClear={clearSearch}
          total={searchTotal}
          tooMany={searchTooMany}
          onForce={() => setSearchForced(searchQuery)}
          outside={outsideTags}
          onAddGene={() => {
            closeSearch(false);
            openSubmit({ mode: "find", query: searchQuery });
          }}
          here={focusUi.kind === "list" ? null : (g: Gene) => strainOfGene(g, strains)?.id === focusUi.strainId}
        />
        {/* 株の視点の手がかり(P5-1b。SPEC.md 4章)。出す・隠すは描くときに決める */}
        <span ref={hintRef} className="gene-hint gene-hint-wide" data-testid="gene-hint" data-map-avoid role="note">
          タグか『探す』で遺伝子が出ます
        </span>
      </div>
      {strainNav && (
        <nav className="strain-nav" aria-label="隣の菌へ" data-testid="strain-nav" data-map-avoid>
          {strainNav.map(({ dir, to }) => (
            <button
              key={dir}
              type="button"
              className="strain-nav-button"
              data-testid={dir < 0 ? "strain-prev" : "strain-next"}
              disabled={!to}
              aria-label={to ? `${dir < 0 ? "前" : "次"}の菌: ${to.displayName}` : undefined}
              title={to?.displayName}
              onClick={() => stepRef.current(dir)}
            >
              {dir < 0 ? "‹ 前の菌" : "次の菌 ›"}
            </button>
          ))}
        </nav>
      )}
      {focusUi.kind !== "list" && (
        <div className="map-tools">
          <TagFilter
            tags={tagList}
            loading={tagLoading}
            selected={selectedTags}
            hitCount={hitCount}
            mode={tagMode}
            onModeChange={changeTagMode}
            andEmpty={tagAndEmpty}
            open={tagPanelOpen}
            onOpenChange={(open) => {
              setTagPanelOpen(open);
              if (open) setFavPanelOpen(false);
            }}
            onChange={changeTags}
          />
          <DisplayNameSwitch
            mode={displayMode}
            open={displayMenuOpen}
            onOpenChange={setDisplayMenuOpen}
            onChange={changeDisplay}
          />
          {focusUi.kind === "strain" && favCountHere > 0 && (
            <button
              type="button"
              className={`fav-only-button${favOnly ? " tag-button-active" : ""}`}
              data-testid="fav-only"
              data-personal-ui
              data-map-avoid
              aria-pressed={favOnly}
              title="お気に入りだけを表示(「お気に入り」タグだけを選ぶ)"
              onClick={toggleFavOnly}
            >
              ★だけ
            </button>
          )}
          <span
            ref={hintNarrowRef}
            className="gene-hint gene-hint-narrow"
            data-testid="gene-hint-narrow"
            data-map-avoid
            role="note"
          >
            タグで遺伝子が出ます
          </span>
        </div>
      )}
      <canvas ref={canvasRef} className="map" data-testid="map" aria-label="ゲノムの地図" />
      <ul ref={listRef} className="sr-only" aria-label="細菌の一覧" data-testid="bacteria">
        {bacteria.map((b) => (
          <li key={b.strainId} data-strain={b.strainId}>
            {names.get(b.strainId)}
            {b.available ? "" : `(${PLACEHOLDER_MESSAGE})`}
            {(favCounts.get(b.strainId) ?? 0) > 0 ? `(お気に入り ${favCounts.get(b.strainId)} 件)` : ""}
          </li>
        ))}
      </ul>
      <ul ref={labelsRef} className="sr-only" aria-label="地図の上の遺伝子" data-testid="gene-labels" />
      {/* 縮尺は L 字の中が空いているので、線と文字だけをラベルが避ける */}
      <div ref={scaleRef} className="scale-bar" data-testid="scale-bar" hidden>
        <div className="scale-bar-vline" data-testid="scale-bar-vertical" data-map-avoid />
        <div className="scale-bar-line" data-testid="scale-bar-horizontal" data-map-avoid />
        <div className="scale-bar-text" data-map-avoid />
        <div className="scale-bar-note" data-testid="emphasis-note" data-map-avoid hidden />
      </div>
      {panelGene && (
        <GenePanel
          key={panelGene.id}
          gene={panelGene}
          replicon={panelReplicon}
          locusTagLabel={panelStrain?.locusTagLabel ?? null}
          onClose={() => closePanelRef.current()}
          onFocus={panelPreview ? () => focusPreviewRef.current() : undefined}
          loadAnnotation={panelAnnotationLoader}
          favorite={favoriteControl}
          notes={notesControl}
        />
      )}
      {submitTarget && (
        <SubmitDialog
          key={submitKey}
          target={submitTarget}
          onClose={() => setSubmitTarget(null)}
          strains={strains}
          defaultStrainId={focusUi.kind === "list" ? null : focusUi.strainId}
          search={runSearch}
          describe={describeCandidate}
          version={searchVersion}
          loading={searchLoading}
          strainOf={(g) => strainOfGene(g, strains)}
          knownNames={knownNames}
          tags={submitTags}
          onShowGene={(g) => {
            setSubmitTarget(null);
            chooseRef.current(g);
          }}
          onSubmitted={(what) => (what === "gene" ? reloadVisitorsRef.current() : setNotesVersion((v) => v + 1))}
          findGene={(id) => genes.findById(id) ?? null}
        />
      )}
      {searchTooMany && !searchOpen && (
        <div className="search-notice" data-testid="search-too-many" data-map-avoid role="status">
          <span>{tooManyText(searchTotal)}</span>
          <button type="button" data-testid="search-force-map" onClick={() => setSearchForced(searchQuery)}>
            それでも表示する
          </button>
        </div>
      )}
      {visitorStatus === "error" && (
        <div className="visitor-status" data-testid="visitor-status" data-map-avoid role="status">
          訪問者の追加を読めませんでした
        </div>
      )}
      <div className="map-message-area" role="status" aria-live="polite">
        {message && (
          <div
            key={message.key}
            className={`map-message${message.text === NO_HITS_AND_MESSAGE ? " map-message-long" : ""}`}
            data-testid="map-message"
            style={{
              left: Math.min(Math.max(message.x, 120), window.innerWidth - 120),
              top: Math.max(message.y - 44, 8),
            }}
          >
            {message.text}
          </div>
        )}
      </div>
    </>
  );
}
