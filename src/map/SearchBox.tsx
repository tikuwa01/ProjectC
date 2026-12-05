// 名前で探す(F-08。SPEC.md 4章)の操作部分。左上の1段目の「探す」と、その下に一時的に出る入力欄と候補。
// 選ぶ・外を押すと閉じる(Esc は MapView が、決まった順番で閉じる。DESIGN.md 4.6.6)。

import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { Gene } from "../model/types";
import { type SearchResult, splitMatch } from "../search/search";

export interface CandidateText {
  /** 2つ目の名前(表示名の設定に合わせる。周辺の遺伝子は「周辺の遺伝子・詳細なし」) */
  secondary: string | null;
  /** 株と DNA 分子(例「K-12 MG1655・染色体」) */
  place: string;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 探す(打つたびに呼ぶ) */
  run: (query: string) => SearchResult;
  describe: (gene: Gene) => CandidateText;
  /** 周辺の遺伝子のファイルを読んでいる途中か */
  loading: boolean;
  /** 読み終えるたびに増える(候補を出し直す) */
  version: number;
  onChoose: (gene: Gene) => void;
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

export function SearchBox({ open, onOpenChange, run, describe, loading, version, onChoose }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listId = useId();
  // 打つたび・周辺の遺伝子を読み終えたときに出し直す
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const result = useMemo(() => run(query), [query, version, run]);

  // 開いたら入力欄へ。外を押したら閉じる
  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    inputRef.current?.select();
    const onDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) onOpenChange(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open, onOpenChange]);

  const choose = (g: Gene) => {
    onOpenChange(false);
    onChoose(g);
  };
  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const n = result.hits.length;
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
  const more = result.total - result.hits.length;

  return (
    <div className="search" ref={wrapRef}>
      <button
        type="button"
        className="search-button"
        data-testid="search-button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="遺伝子を名前で探す"
        onClick={() => onOpenChange(!open)}
      >
        <SearchIcon />
        <span className="search-button-text">探す</span>
      </button>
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
              setQuery(e.target.value);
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
                  <span className="search-place">{d.place}</span>
                </li>
              );
            })}
          </ul>
          {(query.trim() !== "" || loading) && (
            <p className="search-status" data-testid="search-status" role="status">
              {query.trim() === ""
                ? ""
                : result.total === 0
                  ? "見つかりませんでした"
                  : more > 0
                    ? `ほか ${more} 件。もう少し入力してください`
                    : `${result.total} 件`}
              {loading && "(周辺の遺伝子を読み込み中…)"}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
