// 名前で探す(F-08。SPEC.md 4章)の操作部分。左上の1段目の「探す」と、その下に一時的に出る入力欄と候補。
// 選ぶ・外を押すと閉じる(Esc は MapView が、決まった順番で閉じる。DESIGN.md 4.6.6)。

import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { Gene } from "../model/types";
import { type SearchResult, splitMatch } from "../search/search";

/** 探す文字の絞り込みで、地図に全部出す件数の上限(超えたら「それでも表示する」まで出さない。SPEC.md 4章 F-08) */
export const SEARCH_SHOW_LIMIT = 200;

/** 多すぎるときの知らせ */
export function tooManyText(total: number): string {
  return `多すぎて表示できません!(${total.toLocaleString("ja-JP")} 件)`;
}

export interface CandidateText {
  /** 2つ目の名前(表示名の設定に合わせる。周辺の遺伝子は「周辺の遺伝子」) */
  secondary: string | null;
  /** 株と DNA 分子(例「K-12 MG1655・染色体」) */
  place: string;
}

interface Props {
  open: boolean;
  /** 開く・閉じる。chosen は候補を選んで閉じたとき */
  onOpenChange: (open: boolean, chosen?: boolean) => void;
  /** 探す(打つたびに呼ぶ) */
  run: (query: string) => SearchResult;
  describe: (gene: Gene) => CandidateText;
  /** 周辺の遺伝子のファイルを読んでいる途中か */
  loading: boolean;
  /** 読み終えるたびに増える(候補を出し直す) */
  version: number;
  onChoose: (gene: Gene) => void;
  /** 今の菌の遺伝子か(状態の行に「この菌 n 件」を添える)。一覧の視点では null */
  here: ((gene: Gene) => boolean) | null;
  /** 探す文字。窓を閉じても残る絞り込み(F-08) */
  query: string;
  onQueryChange: (query: string) => void;
  /** 選んでいる候補が変わったとき(地図でも目立たせる。閉じていれば null) */
  onActiveChange: (geneId: string | null) => void;
  /** 札の × で絞り込みを解除する */
  onClear: () => void;
  /** タグと合わせたヒットの数(2株の合計) */
  total: number;
  /** 多すぎて地図に出していないか */
  tooMany: boolean;
  /** 「それでも表示する」 */
  onForce: () => void;
  /** タグのせいで地図に出ない遺伝子か(候補の行に「タグの外」)。タグで絞り込んでいなければ null */
  outside: ((gene: Gene) => boolean) | null;
  /** 「遺伝子を追加・補足する」(タスク6-1)。渡さなければ出さない */
  onAddGene?: () => void;
}

function Highlight({ text, query }: { text: string; query: string }) {
  return (
    <>
      {splitMatch(text, query).map((p, i) =>
        p.match ? (
          <mark key={i} className="search-mark">
            {p.text}
          </mark>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </>
  );
}

function SearchIcon() {
  return (
    <svg className="search-icon" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="6.5" cy="6.5" r="4.75" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <line x1="10" y1="10" x2="14.5" y2="14.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function SearchBox({
  open,
  onOpenChange,
  run,
  describe,
  loading,
  version,
  onChoose,
  here,
  query,
  onQueryChange,
  onActiveChange,
  onClear,
  total,
  tooMany,
  onForce,
  outside,
  onAddGene,
}: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [active, setActive] = useState(0);
  const listId = useId();
  // 打つたび・周辺の遺伝子を読み終えたときに出し直す
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const result = useMemo(() => run(query), [query, version, run]);

  // 開いたら入力欄へ。外を押したら閉じる
  // 開いたときだけ、入力欄に移って文字を選ぶ。onOpenChange は描き直しのたびに新しくなるので、
  // 依存に入れると1文字ごとに選び直して、次の1文字で置き換わってしまう(2026-12-05 のバグ)
  const onOpenChangeRef = useRef(onOpenChange);
  useEffect(() => {
    onOpenChangeRef.current = onOpenChange;
  }, [onOpenChange]);
  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    inputRef.current?.select();
    const onDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) onOpenChangeRef.current(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  // 選んでいる候補を地図でも目立たせる(窓が開いている間だけ)
  const activeId =
    open && query.trim() !== "" ? (result.hits[Math.min(active, result.hits.length - 1)]?.gene.id ?? null) : null;
  useEffect(() => {
    onActiveChange(activeId);
  }, [activeId, onActiveChange]);
  const hereCount = here ? result.hits.filter((h) => here(h.gene)).length : null;

  const choose = (g: Gene) => {
    onOpenChange(false, true);
    onChoose(g);
  };
  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const n = result.hits.length;
    // Esc で窓を閉じるのは MapView(ウィンドウの keydown)。Firefox は type="search" の欄で Esc を押すと中身を消すので、
    // その既定の動きだけ止める(探す文字は閉じたあとも札として残す。F-08)
    if (e.key === "Escape") e.preventDefault();
    if (e.key === "ArrowDown" && n > 0) {
      e.preventDefault();
      setActive((a) => (a + 1) % n);
    } else if (e.key === "ArrowUp" && n > 0) {
      e.preventDefault();
      setActive((a) => (a - 1 + n) % n);
    } else if (e.key === "Enter" && n > 0) {
      e.preventDefault();
      choose(result.hits[Math.min(active, n - 1)]!.gene);
    }
  };
  const optionId = (i: number) => `${listId}-o${i}`;
  /** 札を出すか(窓を閉じていて、文字が残っている) */
  const kept = !open && query.trim() !== "";
  const more = result.total - result.hits.length;

  return (
    <div className="search" ref={wrapRef}>
      {kept ? (
        // 絞り込みの札(F-08): 文字を押すとその文字のまま窓が開き、× で解除する
        <span className="search-chip" data-testid="search-chip" data-map-avoid>
          <button
            type="button"
            className="search-button search-button-active"
            data-testid="search-button"
            aria-haspopup="listbox"
            aria-expanded={open}
            aria-label={`探す文字の絞り込み「${query}」。押すと直せる`}
            onClick={() => onOpenChange(!open)}
          >
            <SearchIcon />
            <span className="search-chip-label">検索:</span>
            <span className="search-chip-query" data-testid="search-chip-query">
              {query.trim()}
            </span>
            <span className="search-chip-count">
              {tooMany ? "・多すぎ" : `・ヒット ${total.toLocaleString("ja-JP")}`}
            </span>
          </button>
          <button
            type="button"
            className="search-clear"
            data-testid="search-clear"
            aria-label="探す文字の絞り込みを解除"
            onClick={onClear}
          >
            ×
          </button>
        </span>
      ) : (
        <button
          type="button"
          className="search-button"
          data-testid="search-button"
          data-map-avoid
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-label="遺伝子を名前で探す"
          onClick={() => onOpenChange(!open)}
        >
          <SearchIcon />
          <span className="search-button-text">探す</span>
        </button>
      )}
      {open && (
        <div className="search-popup" data-testid="search-popup">
          <input
            ref={inputRef}
            className="search-input"
            data-testid="search-input"
            type="search"
            role="combobox"
            aria-label="遺伝子名・タンパク質名・番号"
            aria-expanded={result.hits.length > 0}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={
              result.hits.length > 0 ? optionId(Math.min(active, result.hits.length - 1)) : undefined
            }
            placeholder="遺伝子名・タンパク質名・番号"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            enterKeyHint="search"
            value={query}
            onChange={(e) => {
              onQueryChange(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
          />
          <ul className="search-list" id={listId} role="listbox" aria-label="候補" data-testid="search-results">
            {result.hits.map((h, i) => {
              const d = describe(h.gene);
              const otherMatch = h.matched !== h.gene.symbol && h.matched !== d.secondary ? h.matched : null;
              return (
                <li
                  key={h.gene.id}
                  id={optionId(i)}
                  role="option"
                  aria-selected={i === active}
                  className="search-option"
                  data-gene={h.gene.id}
                  data-origin={h.gene.origin === "neighbor" ? "neighbor" : "detailed"}
                  // 押したときに入力欄からフォーカスが外れて閉じないように
                  onPointerDown={(e) => e.preventDefault()}
                  onPointerEnter={() => setActive(i)}
                  onClick={() => choose(h.gene)}
                >
                  <span className="search-symbol">
                    <Highlight text={h.gene.symbol} query={query} />
                  </span>
                  <span className="search-secondary">
                    {d.secondary && <Highlight text={d.secondary} query={query} />}
                    {otherMatch && (
                      <span className="search-other">
                        {" "}
                        (<Highlight text={otherMatch} query={query} />)
                      </span>
                    )}
                  </span>
                  <span className="search-place">
                    {d.place}
                    {h.memo && (
                      <span className="search-memo" data-testid="search-memo">
                        ★ メモに一致
                      </span>
                    )}
                    {outside?.(h.gene) && (
                      <span className="search-outside" data-testid="search-outside">
                        タグの外
                      </span>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
          {((query.trim() !== "" && !tooMany) || loading) && (
            <p className="search-status" data-testid="search-status" role="status">
              {query.trim() === ""
                ? ""
                : tooMany
                  ? ""
                  : result.total === 0
                    ? "見つかりませんでした"
                    : more > 0
                      ? `ほか ${more} 件。もう少し入力してください`
                      : `${result.total} 件`}
              {query.trim() !== "" && hereCount !== null && result.total > 0 && `(この菌 ${hereCount} 件)`}
              {loading && "(周辺の遺伝子を読み込み中…)"}
            </p>
          )}
          {onAddGene && (
            <button
              type="button"
              className="search-add"
              data-testid="search-add"
              onPointerDown={(e) => e.preventDefault()}
              onClick={onAddGene}
            >
              遺伝子を追加・補足する
            </button>
          )}
          {query.trim() !== "" && tooMany && (
            <p className="search-status search-too-many" data-testid="search-too-many-status">
              {tooManyText(total)}
              <button type="button" className="search-force" data-testid="search-force" onClick={onForce}>
                それでも表示する
              </button>
            </p>
          )}
        </div>
      )}
    </div>
  );
}
