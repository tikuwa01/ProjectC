// 遺伝子の詳細パネル(F-03。DESIGN.md 4.6.3)。パソコンは右、スマートフォンは下に、滑って出る(Q-16)。
// × で閉じても、カメラと URL は変えない(DESIGN.md 4.3)。

import { useEffect, useState } from "react";
import { type Annotation, toAnnotation } from "../model/annotation";
import { spanLength } from "../model/geometry";
import type { Gene, Replicon } from "../model/types";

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
}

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

function AnnotationSection({ state }: { state: AnnotationState }) {
  if (state === "loading")
    return (
      <p className="gene-panel-note" data-testid="annotation-status">
        詳細を読んでいます…
      </p>
    );
  if (state === "none")
    return (
      <p className="gene-panel-note" data-testid="annotation-status">
        詳細はまだありません。
      </p>
    );
  if (state === "error")
    return (
      <p className="gene-panel-note" data-testid="annotation-status">
        詳細を読めませんでした。
      </p>
    );
  // GO から付いたタグがあれば「未分類」は出さない(遺伝子のタグは role_tags と role_tags_go の和。DESIGN.md 7.11)
  const keywordTags = state.goTags.length > 0 ? state.roleTags.filter((t) => t !== UNCLASSIFIED_TAG) : state.roleTags;
  return (
    <section className="gene-panel-annotation" data-testid="annotation">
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
      {state.goTags.length > 0 && (
        <p className="gene-panel-note" data-testid="annotation-go-note">
          「GO から」の印は、UniProt の GO から付けたタグです(キーワードからではありません)。
        </p>
      )}
      {state.proteinName ? (
        <p className="gene-panel-protein">{state.proteinName}</p>
      ) : (
        state.productNcbi && (
          <p className="gene-panel-protein" data-testid="annotation-product">
            <span className="gene-panel-label-inline">NCBI の産物名:</span> {state.productNcbi}
          </p>
        )
      )}
      {state.sharedLoci.length > 0 && (
        <p className="gene-panel-note" data-testid="annotation-shared">
          このタンパク質の UniProt の項目は、{state.sharedLoci.join("・")} と共通です(同じ配列のコピー)。
        </p>
      )}
      {state.summaryJa ? (
        <>
          <p className="gene-panel-summary">{state.summaryJa}</p>
          <p className="gene-panel-auto-note">自動で作った要約(未確認)</p>
        </>
      ) : (
        // 要約がない詳細(「名前と UniProt だけ」の株など。SPEC.md 7章)
        <p className="gene-panel-note" data-testid="annotation-no-summary">
          詳細はまだありません。
        </p>
      )}
      {state.functionEn && (
        <details className="gene-panel-original">
          <summary>原文を見る</summary>
          <p lang="en">{state.functionEn}</p>
        </details>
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

export function GenePanel({ gene, replicon, locusTagLabel, onClose, onFocus, loadAnnotation }: Props) {
  const detailed = gene.origin !== "neighbor" ? gene : null;
  const visitor = gene.origin === "visitor" ? gene : null;
  const pos = positionText(gene, replicon);
  const annotation = useAnnotation(detailed ? undefined : loadAnnotation);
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
          <h2 className="gene-panel-symbol">{gene.symbol}</h2>
          {detailed?.proteinName && <p className="gene-panel-protein">{detailed.proteinName}</p>}
          {detailed?.alias && <p className="gene-panel-alias">通称 {detailed.alias}</p>}
          {symbolSourceNote(gene) && (
            <p className="gene-panel-symbol-source" data-testid="gene-panel-symbol-source">
              {symbolSourceNote(gene)}
            </p>
          )}
        </div>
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
      {annotation && <AnnotationSection state={annotation} />}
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
                aria-label={`UniProt ${uniprotId} の立体構造(新しいタブ)`}
              >
                {uniprotId} 立体構造を見る ↗
              </a>
            </dd>
          </div>
        )}
      </dl>
    </aside>
  );
}
