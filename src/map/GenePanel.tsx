// 遺伝子の詳細パネル(F-03。DESIGN.md 4.6.3)。パソコンは右、スマートフォンは下に、滑って出る(Q-16)。
// × で閉じても、カメラと URL は変えない(DESIGN.md 4.3)。

import { useEffect, useRef, useState } from "react";
import {
  type Annotation,
  GO_ASPECTS,
  GO_SOURCE_NOTE,
  type GoTerm,
  isUnknownFunction,
  panelNames,
  toAnnotation,
  UNKNOWN_FUNCTION_NOTE,
} from "../model/annotation";
import { spanLength } from "../model/geometry";
import type { Gene, Replicon } from "../model/types";
import type { VisitorNote } from "../model/visitor";
import { clampMemo, MEMO_LIMIT, memoLength } from "../personal/favorites";

/** パネルの大きさ(styles.css と同じ値)。遺伝子の視点は、パネルが覆う分を除いた部分の中心に置く */
export const PANEL = {
  /** これ以上の幅の画面では右に出す */
  sideMinWidth: 768,
  sideWidth: 360,
  /** スマートフォン: 画面の高さ × ratio(最大 maxHeight) */
  bottomRatio: 0.45,
  bottomMaxHeight: 360,
} as const;

/** パネルが画面を覆う分(px) */
export function panelInsets(viewport: { width: number; height: number }): { right: number; bottom: number } {
  if (viewport.width >= PANEL.sideMinWidth) return { right: PANEL.sideWidth, bottom: 0 };
  return { right: 0, bottom: Math.min(viewport.height * PANEL.bottomRatio, PANEL.bottomMaxHeight) };
}

/** UniProt のその項目の、立体構造の欄(F-07。SPEC.md 4章) */
export function uniprotStructureUrl(id: string): string {
  return `https://www.uniprot.org/uniprotkb/${encodeURIComponent(id)}/entry#structure`;
}

/** 詳細パネルの札: 中身の出どころ(SPEC.md 7章。開発の用語は出さない) */
export const ORIGIN_TEXT: Record<Gene["origin"], string | null> = {
  // 初期データ(手書きの説明つきの見本)。特別扱いに見えないよう、「自動収集」と同じ灰色(P5-1b)
  initial: "手書きの説明",
  visitor: "訪問者の追加・未確認",
  // 周辺の遺伝子には種類の札を出さない(詳細があれば「自動収集」の札だけ。2026-12-08 ユーザー)
  neighbor: null,
};

/** 位置・鎖・長さ(例「363,231–366,305 / −鎖 / 3,075 bp」) */
export function positionText(gene: Gene, replicon: Replicon | undefined): string | null {
  if (!gene.position || !replicon?.length) return null;
  const { start, end, strand } = gene.position;
  const n = (x: number) => x.toLocaleString("en-US");
  const len = spanLength(gene.position, replicon.length);
  return `${n(start)}–${n(end)} / ${strand === "+" ? "+鎖" : "−鎖"} / ${n(len)} bp`;
}

interface Props {
  gene: Gene;
  replicon: Replicon | undefined;
  /** 遺伝子の番号の呼び名(株ごと。例「b番号」「遺伝子番号(Kazusa)」。Q-18) */
  locusTagLabel?: string | null;
  onClose: () => void;
  /** 下見(株の視点で1回押した遺伝子)のときだけ: 「この遺伝子へ寄る」を出し、押すとフォーカスする */
  onFocus?: () => void;
  /** 周辺の遺伝子の詳細(全遺伝子の詳細。SPEC.md 7章)を保存先から読む。保存先がなければ渡さない */
  loadAnnotation?: () => Promise<unknown[]>;
  /** お気に入りと自分だけのメモ(F-11・F-12。ブラウザだけに保存) */
  favorite?: FavoriteControl;
  /** 訪問者の補足(タスク6-1。番号のある遺伝子だけ)。保存先がなければ渡さない */
  notes?: NotesControl;
}

/** 詳細パネルの訪問者の補足(SPEC.md 6章 Q-07) */
export interface NotesControl {
  /** 補足を読む(パネルを開いたとき・送ったあと) */
  load: () => Promise<VisitorNote[]>;
  /** 読み直すたびに増える */
  version: number;
  /** 「補足を書く」 */
  onWrite: () => void;
}

/** 詳細パネルのお気に入りとメモ(F-11・F-12) */
export interface FavoriteControl {
  /** お気に入りにできるか(遺伝子の番号がある遺伝子だけ。訪問者の追加は今は対象外。Q-38) */
  eligible: boolean;
  on: boolean;
  memo: string;
  onToggle: () => void;
  onMemo: (text: string) => void;
}

export const FAVORITE_INELIGIBLE_NOTE = "訪問者の追加は、承認された遺伝子だけお気に入りにできます(準備中)。";

/** 追加された日時(例「2026-12-05 14:03」。見ている人の時刻で) */
export function createdText(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

type AnnotationState = "loading" | "none" | "error" | Annotation;

/** 全遺伝子の詳細を、パネルを開いたときに1回だけ読む */
function useAnnotation(load: (() => Promise<unknown[]>) | undefined): AnnotationState | null {
  const [state, setState] = useState<AnnotationState | null>(load ? "loading" : null);
  useEffect(() => {
    if (!load) return;
    let alive = true;
    load().then(
      (rows) => alive && setState(toAnnotation(rows) ?? "none"),
      () => alive && setState("error"),
    );
    return () => {
      alive = false;
    };
  }, [load]);
  return state;
}

/** 役割タグの対応表で、どれも当たらないときのタグ(data/role-tag-map.json の unknownTag) */
const UNCLASSIFIED_TAG = "未分類";

const UNCLASSIFIED_TITLE = "UniProt に、タグにできるキーワードや GO がありません(働きが分かっていないとは限りません)";
const GO_TAG_TITLE = "UniProt の GO から付けたタグ(キーワードからではない)";

/** 各種類の GO を最初に出す数。残りは「ほか n 件」の中(SPEC.md 4章 F-03) */
export const GO_VISIBLE = 5;

/** 出典の小さな印(NCBI / UniProt / GO) */
function SourceMark({ source }: { source: string }) {
  return (
    <span className="gene-panel-source-mark" data-testid="source-mark">
      {source}
    </span>
  );
}

function GoList({ terms }: { terms: GoTerm[] }) {
  return (
    <ul className="gene-panel-go-list">
      {terms.map((t) => (
        <li key={t.id}>
          {t.name} <span className="gene-panel-go-id">{t.id}</span>
        </li>
      ))}
    </ul>
  );
}

function AnnotationSection({
  state,
  locusTag,
  symbol,
  quiet,
}: {
  state: AnnotationState;
  locusTag: string;
  symbol: string;
  /**
   * 手書きの説明がある遺伝子(初期データ): 読み込み中・行なし・読めないの文は出さない。
   * 手書きと重なる「自動収集」の札・役割タグ・名前の行・機能未詳の注記も出さず、EC・キーワード・GO・出典だけを足す(SPEC.md 4章 F-03、提案 C の案1)
   */
  quiet: boolean;
}) {
  if (typeof state !== "object") {
    if (quiet) return null;
    const text =
      state === "loading"
        ? "詳細を読んでいます…"
        : state === "none"
          ? "詳細はまだありません。"
          : "詳細を読めませんでした。";
    return (
      <p className="gene-panel-note" data-testid="annotation-status">
        {text}
      </p>
    );
  }
  // GO から付いたタグがあれば「未分類」は出さない(遺伝子のタグは role_tags と role_tags_go の和。DESIGN.md 7.11)
  const keywordTags = state.goTags.length > 0 ? state.roleTags.filter((t) => t !== UNCLASSIFIED_TAG) : state.roleTags;
  const names = panelNames(state, locusTag, symbol);
  const goCount = state.go.P.length + state.go.F.length + state.go.C.length;
  return (
    <section className="gene-panel-annotation" data-testid="annotation">
      {!quiet && (
        <p className="gene-panel-chips">
          <span className="gene-panel-badge gene-panel-badge-auto">自動収集</span>
          {keywordTags.map((t) => (
            <span key={t} className="gene-panel-chip" title={t === UNCLASSIFIED_TAG ? UNCLASSIFIED_TITLE : undefined}>
              {t}
            </span>
          ))}
          {state.goTags.map((t) => (
            <span
              key={`go-${t}`}
              className="gene-panel-chip gene-panel-chip-go"
              data-testid="annotation-go-tag"
              title={GO_TAG_TITLE}
            >
              {t}
              <sup className="gene-panel-chip-go-mark">GO から</sup>
            </span>
          ))}
        </p>
      )}
      {!quiet && state.goTags.length > 0 && (
        <p className="gene-panel-note" data-testid="annotation-go-note">
          「GO から」の印は、UniProt の GO から付けたタグです(キーワードからではありません)。
        </p>
      )}
      {!quiet && names.primary && (
        <p className="gene-panel-protein" data-testid="annotation-name">
          {names.primary.text} <SourceMark source={names.primary.source} />
        </p>
      )}
      {!quiet && names.secondary && (
        <p className="gene-panel-alt-name" data-testid="annotation-alt-name">
          {names.secondary.source === "NCBI" ? "NCBI の名前" : "UniProt の名前"}: {names.secondary.text}{" "}
          <SourceMark source={names.secondary.source} />
        </p>
      )}
      {state.sharedLoci.length > 0 && (
        <p className="gene-panel-note" data-testid="annotation-shared">
          このタンパク質の UniProt の項目は、{state.sharedLoci.join("・")} と共通です(同じ配列のコピー)。
        </p>
      )}
      {state.summaryJa && (
        <>
          <p className="gene-panel-summary">{state.summaryJa}</p>
          <p className="gene-panel-auto-note">自動で作った要約(未確認)</p>
        </>
      )}
      {state.functionEn && (
        <details className="gene-panel-original">
          <summary>原文を見る</summary>
          <p lang="en">{state.functionEn}</p>
        </details>
      )}
      {!quiet && isUnknownFunction(state, locusTag, symbol) && (
        <p className="gene-panel-note" data-testid="annotation-unknown">
          {UNKNOWN_FUNCTION_NOTE}
        </p>
      )}
      {state.ec.length > 0 && (
        <div className="gene-panel-field" data-testid="annotation-ec">
          <h3 className="gene-panel-field-head">
            EC 番号 <SourceMark source="UniProt" />
          </h3>
          <p className="gene-panel-field-body">{state.ec.join(", ")}</p>
        </div>
      )}
      {state.keywords.length > 0 && (
        <div className="gene-panel-field" data-testid="annotation-keywords">
          <h3 className="gene-panel-field-head">
            キーワード <SourceMark source="UniProt" />
          </h3>
          <p className="gene-panel-field-body gene-panel-keywords" lang="en">
            {state.keywords.map((k) => (
              <span key={k} className="gene-panel-keyword">
                {k}
              </span>
            ))}
          </p>
        </div>
      )}
      {goCount > 0 && (
        <div className="gene-panel-field" data-testid="annotation-go">
          <h3 className="gene-panel-field-head">
            GO <SourceMark source="GO" />
          </h3>
          <p className="gene-panel-field-note" data-testid="annotation-go-source">
            UniProt の項目に載っている GO です。{GO_SOURCE_NOTE}。
          </p>
          {GO_ASPECTS.filter((a) => state.go[a.key].length > 0).map((a) => {
            const terms = state.go[a.key];
            const rest = terms.slice(GO_VISIBLE);
            return (
              <div key={a.key} className="gene-panel-go" data-testid={`annotation-go-${a.key}`}>
                <h4 className="gene-panel-go-head">{a.label}</h4>
                <div lang="en">
                  <GoList terms={terms.slice(0, GO_VISIBLE)} />
                </div>
                {rest.length > 0 && (
                  <details className="gene-panel-original" data-testid="annotation-go-more">
                    <summary>ほか {rest.length} 件</summary>
                    <div lang="en">
                      <GoList terms={rest} />
                    </div>
                  </details>
                )}
              </div>
            );
          })}
        </div>
      )}
      {state.sources.length > 0 && (
        <p className="gene-panel-sources" data-testid="annotation-sources">
          出典: {state.sources.join(" / ")}
          {state.reviewed !== null && (
            <span className="gene-panel-reviewed" data-testid="annotation-reviewed">
              {state.reviewed ? "(UniProt: Swiss-Prot・人が確かめた項目)" : "(UniProt: TrEMBL・機械の注釈)"}
            </span>
          )}
        </p>
      )}
    </section>
  );
}

/** 名前の出どころの注記(UniProt から取った名前だけ。SPEC.md Q-30) */
export function symbolSourceNote(gene: Pick<Gene, "symbolSource">): string | null {
  return gene.symbolSource === "uniprot" ? "名前は UniProt から(NCBI に遺伝子名がないため)" : null;
}

export function GenePanel({ gene, replicon, locusTagLabel, onClose, onFocus, loadAnnotation, favorite, notes }: Props) {
  const detailed = gene.origin !== "neighbor" ? gene : null;
  const visitor = gene.origin === "visitor" ? gene : null;
  const pos = positionText(gene, replicon);
  // 初期データも番号があれば同じ詳細を読む(特別扱いしない。SPEC.md 4章 F-03)。訪問者の追加は保存先が別
  const annotation = useAnnotation(visitor ? undefined : loadAnnotation);
  const rows: [string, string | null][] = [
    ["説明", detailed?.description ?? null],
    [locusTagLabel ?? "遺伝子の番号", gene.locusTag],
    ["RefSeq の番号", gene.refSeqLocusTag ?? null],
    ["位置", pos],
    ["DNA 分子", replicon?.name ?? null],
    ["追加日時", createdText(visitor?.createdAt)],
    ["出典", visitor?.sourceNote ?? null],
  ];
  // 周辺の遺伝子は、全遺伝子の詳細の UniProt の番号を使う(F-07。SPEC.md 4章)
  const uniprotId = detailed?.uniprotId ?? (annotation && typeof annotation === "object" ? annotation.uniprotId : null);
  return (
    <aside className="gene-panel" data-testid="gene-panel" data-map-avoid aria-label={`遺伝子 ${gene.symbol} の詳細`}>
      <div className="gene-panel-head">
        <div>
          <h2 className={`gene-panel-symbol${favorite?.eligible ? " gene-panel-symbol-starred" : ""}`}>
            {gene.symbol}
          </h2>
          {detailed?.proteinName && <p className="gene-panel-protein">{detailed.proteinName}</p>}
          {detailed?.alias && <p className="gene-panel-alias">通称 {detailed.alias}</p>}
          {symbolSourceNote(gene) && (
            <p className="gene-panel-symbol-source" data-testid="gene-panel-symbol-source">
              {symbolSourceNote(gene)}
            </p>
          )}
        </div>
        <div className="gene-panel-actions">
          {favorite?.eligible && (
            <button
              type="button"
              className={`gene-panel-star${favorite.on ? " gene-panel-star-on" : ""}`}
              data-testid="gene-panel-star"
              data-personal-ui
              aria-pressed={favorite.on}
              aria-label={favorite.on ? `${gene.symbol} をお気に入りから外す` : `${gene.symbol} をお気に入りに追加`}
              title={favorite.on ? "お気に入りから外す" : "お気に入りに追加"}
              onClick={favorite.onToggle}
            >
              {favorite.on ? "★" : "☆"}
            </button>
          )}
          <button
            type="button"
            className="gene-panel-close"
            data-testid="gene-panel-close"
            aria-label="詳細を閉じる"
            onClick={onClose}
          >
            ×
          </button>
        </div>
      </div>
      {onFocus && (
        <button type="button" className="gene-panel-focus" data-testid="gene-panel-focus" onClick={onFocus}>
          この遺伝子へ寄る
        </button>
      )}
      {!detailed && !(annotation && typeof annotation === "object") && (
        <p className="gene-panel-note" data-testid="gene-panel-neighbor-note">
          この遺伝子は、位置・向き・名前だけを載せています(説明・タンパク質名・UniProt はありません)。
        </p>
      )}
      {annotation && !detailed && (
        <AnnotationSection state={annotation} locusTag={gene.locusTag ?? ""} symbol={gene.symbol} quiet={false} />
      )}
      {detailed && (
        <div className="gene-panel-chips">
          <span
            className={`gene-panel-badge${visitor ? " gene-panel-badge-visitor" : " gene-panel-badge-auto"}`}
            data-testid="gene-panel-origin"
          >
            {ORIGIN_TEXT[detailed.origin]}
          </span>
          {detailed.roleTags.map((t) => (
            <span key={t} className="gene-panel-chip">
              {t}
            </span>
          ))}
        </div>
      )}
      <dl className="gene-panel-rows">
        {rows
          .filter((r): r is [string, string] => !!r[1])
          .map(([k, v]) => (
            <div key={k} className="gene-panel-row">
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        {uniprotId && (
          <div className="gene-panel-row">
            <dt>UniProt</dt>
            <dd>
              <a
                className="gene-panel-link"
                data-testid="uniprot-link"
                href={uniprotStructureUrl(uniprotId)}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${uniprotId} 立体構造を見る(UniProt、新しいタブ)`}
              >
                {uniprotId} 立体構造を見る ↗
              </a>
            </dd>
          </div>
        )}
      </dl>
      {/* 手書きの説明がある遺伝子は、詳細の欄を手書きの説明の下に足す(SPEC.md 4章 F-03) */}
      {annotation && detailed && (
        <AnnotationSection state={annotation} locusTag={gene.locusTag ?? ""} symbol={gene.symbol} quiet />
      )}
      {notes && <NotesSection control={notes} />}
      {favorite && !favorite.eligible && (
        <p className="gene-panel-note" data-testid="gene-panel-star-note">
          {FAVORITE_INELIGIBLE_NOTE}
        </p>
      )}
      {favorite?.eligible && favorite.on && <MemoEditor memo={favorite.memo} onSave={favorite.onMemo} />}
    </aside>
  );
}

/** 訪問者の補足(タスク6-1)。なければ「補足を書く」だけ */
function NotesSection({ control }: { control: NotesControl }) {
  const { load, version, onWrite } = control;
  const [state, setState] = useState<VisitorNote[] | "loading" | "error">("loading");
  useEffect(() => {
    let alive = true;
    load().then(
      (n) => alive && setState(n),
      () => alive && setState("error"),
    );
    return () => {
      alive = false;
    };
  }, [load, version]);
  return (
    <section className="gene-panel-notes" data-testid="gene-panel-notes" aria-label="訪問者の補足">
      {Array.isArray(state) && state.length > 0 && (
        <>
          <h3 className="gene-panel-notes-title">訪問者の補足</h3>
          <ul>
            {state.map((n) => (
              <li key={n.id} className="gene-panel-note-item" data-testid="gene-panel-note-item">
                <span className="gene-panel-badge gene-panel-badge-visitor">訪問者の補足・未確認</span>
                {createdText(n.createdAt) && <span className="gene-panel-note-date">{createdText(n.createdAt)}</span>}
                <p className="gene-panel-note-text">{n.note}</p>
                {n.sourceNote && <p className="gene-panel-note-source">出典: {n.sourceNote}</p>}
              </li>
            ))}
          </ul>
        </>
      )}
      {state === "error" && <p className="gene-panel-note">訪問者の補足を読めませんでした</p>}
      <button type="button" className="gene-panel-write" data-testid="gene-panel-write" onClick={onWrite}>
        補足を書く
      </button>
    </section>
  );
}

/** 自分だけのメモ(F-12): 打つのをやめて 0.5 秒後と、欄を離れたときに保存する */
function MemoEditor({ memo, onSave }: { memo: string; onSave: (text: string) => void }) {
  const [text, setText] = useState(memo);
  const [saved, setSaved] = useState<string | null>(null);
  const timer = useRef(0);
  const latest = useRef({ text, onSave, memo });
  useEffect(() => {
    latest.current = { text, onSave, memo };
  });
  // 別のタブ・読み込みで変わったら、打っていない間だけ合わせる
  useEffect(() => {
    if (timer.current === 0) setText(memo);
  }, [memo]);
  const save = () => {
    window.clearTimeout(timer.current);
    timer.current = 0;
    const { text: t, onSave: f, memo: m } = latest.current;
    if (t !== m) {
      f(t);
      setSaved("保存しました(このブラウザだけ)");
    }
  };
  // パネルを閉じる・別の遺伝子へ移るときも保存する
  useEffect(() => () => save(), []);
  const n = memoLength(text);
  return (
    <div className="gene-panel-memo" data-testid="gene-panel-memo" data-personal-ui>
      <label htmlFor="gene-memo" className="gene-panel-memo-label">
        自分だけのメモ(このブラウザに保存)
      </label>
      <textarea
        id="gene-memo"
        data-testid="gene-memo"
        rows={4}
        value={text}
        aria-describedby="gene-memo-count gene-memo-note"
        onChange={(e) => {
          const next = clampMemo(e.target.value);
          // すぐ離れても(描き直しの前でも)、打った文字を保存するよう、先に覚えておく
          latest.current = { ...latest.current, text: next };
          setText(next);
          setSaved(null);
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(save, MEMO_SAVE_DELAY_MS);
        }}
        onBlur={save}
      />
      <div className="gene-panel-memo-foot">
        <span id="gene-memo-count" data-testid="gene-memo-count">
          {n.toLocaleString("en-US")} / {MEMO_LIMIT.toLocaleString("en-US")} 文字
        </span>
        <span role="status" aria-live="polite" data-testid="gene-memo-saved">
          {saved}
        </span>
      </div>
      <p id="gene-memo-note" className="gene-panel-memo-note">
        外へは送りません。ブラウザのデータを消すと失われるので、「★」の窓から書き出してください。
      </p>
    </div>
  );
}

/** メモを保存するまでの待ち(打つのをやめてから) */
export const MEMO_SAVE_DELAY_MS = 500;
