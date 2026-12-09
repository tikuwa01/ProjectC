// 役割タグの絞り込み(F-05。SPEC.md 4章、DESIGN.md 4.6.4 C)の操作部分。
// 左上の「戻る」の下の「タグ」ボタンと、タグの一覧(パソコンは左の小窓、スマートフォンは下から出るシート)。

import type { TagMode } from "../filter/tagFilter";
import { TAG_VOCABULARY, type TagCount, UNCLASSIFIED_NOTE } from "../model/tagIndex";

/** タグの一覧の要素の id(地図が、一覧の覆う分を測るため) */
export const TAG_PANEL_ID = "tag-panel";

interface Props {
  /** 今見ている株のタグと件数(選んでいてこの株にないタグは件数 0。未分類は最後) */
  tags: TagCount[];
  /** タグの索引を読んでいる途中か */
  loading: boolean;
  selected: ReadonlySet<string>;
  /** 今見ている株のヒットの数 */
  hitCount: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChange: (next: ReadonlySet<string>) => void;
  /** 複数のタグの組み合わせ(SPEC.md 4章 F-05)。切り替えはタグが2つ以上のときだけ出す */
  mode: TagMode;
  onModeChange: (mode: TagMode) => void;
  /** AND で、今見ている株に全部を持つ遺伝子がない(一覧の中に案内を出す) */
  andEmpty: boolean;
}

/** AND で0件のときの、一覧の中の案内(読み上げは地図の上の知らせだけにするので、ここはふつうの文) */
export const TAG_AND_EMPTY_NOTE =
  "選んだタグを全部持つ遺伝子は、この株にありません。タグを外すか「どれか」に切り替えてください";

export function TagFilter({
  tags,
  loading,
  selected,
  hitCount,
  open,
  onOpenChange,
  onChange,
  mode,
  onModeChange,
  andEmpty,
}: Props) {
  const active = selected.size > 0;
  /** 切り替えを出すか(タグが2つ以上) */
  const combining = selected.size > 1;
  const and = combining && mode === "and";
  const toggle = (tag: string) => {
    const next = new Set(selected);
    if (next.has(tag)) next.delete(tag);
    else next.add(tag);
    onChange(next);
  };
  return (
    <>
      <button
        type="button"
        className={`tag-button${active ? " tag-button-active" : ""}`}
        data-testid="tag-button"
        data-map-avoid
        aria-expanded={open}
        aria-controls={TAG_PANEL_ID}
        onClick={() => onOpenChange(!open)}
      >
        {active ? `タグ ${selected.size}${and ? "(全部)" : ""}・ヒット ${hitCount}` : "タグ"}
      </button>
      {open && (
        <section
          id={TAG_PANEL_ID}
          className="tag-panel"
          data-testid="tag-panel"
          data-map-avoid
          aria-label="役割タグで絞り込む"
        >
          <div className="tag-panel-head">
            <span className="tag-panel-count" data-testid="tag-hit-count" aria-live="polite">
              {active
                ? `ヒット ${hitCount} 個${and ? "(全部を持つ)" : ""}`
                : "タグを選ぶと絞り込みます(どれかを持つ遺伝子)"}
            </span>
            <button
              type="button"
              className="tag-panel-clear"
              data-testid="tag-clear"
              disabled={!active}
              onClick={() => onChange(new Set())}
            >
              解除
            </button>
            <button
              type="button"
              className="tag-panel-close"
              data-testid="tag-close"
              aria-label="閉じる"
              onClick={() => onOpenChange(false)}
            >
              ×
            </button>
          </div>
          {combining && (
            <div className="tag-mode" role="group" aria-label="複数のタグの組み合わせ" data-testid="tag-mode">
              {(
                [
                  ["or", "どれか(OR)"],
                  ["and", "全部(AND)"],
                ] as const
              ).map(([m, text]) => (
                <button
                  key={m}
                  type="button"
                  className="tag-mode-option"
                  data-mode={m}
                  aria-pressed={mode === m}
                  onClick={() => mode !== m && onModeChange(m)}
                >
                  {text}
                </button>
              ))}
            </div>
          )}
          {and && andEmpty && (
            <p className="tag-panel-note tag-and-empty" data-testid="tag-and-empty">
              {TAG_AND_EMPTY_NOTE}
            </p>
          )}
          {loading && (
            <p className="tag-panel-note" data-testid="tag-loading" role="status">
              読み込み中…
            </p>
          )}
          <ul className="tag-list">
            {tags.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  className="tag-chip"
                  data-tag={t.name}
                  data-tag-id={t.id}
                  aria-pressed={selected.has(t.id)}
                  onClick={() => toggle(t.id)}
                >
                  {t.name} <span className="tag-chip-count">{t.count}</span>
                </button>
              </li>
            ))}
          </ul>
          {tags.some((t) => t.id === TAG_VOCABULARY.unclassifiedId) && (
            <p className="tag-panel-note" data-testid="tag-unclassified-note">
              {UNCLASSIFIED_NOTE}
            </p>
          )}
        </section>
      )}
    </>
  );
}
