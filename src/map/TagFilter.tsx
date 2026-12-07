// 役割タグの絞り込み(F-05。SPEC.md 4章、DESIGN.md 4.6.4 C)の操作部分。
// 左上の「戻る」の下の「タグ」ボタンと、タグの一覧(パソコンは左の小窓、スマートフォンは下から出るシート)。

import type { TagCount } from "../filter/tagFilter";

/** タグの一覧の要素の id(地図が、一覧の覆う分を測るため) */
export const TAG_PANEL_ID = "tag-panel";

interface Props {
  /** 今見ている株のタグと件数(選んでいてこの株にないタグは件数 0) */
  tags: TagCount[];
  selected: ReadonlySet<string>;
  /** 今見ている株のヒットの数 */
  hitCount: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChange: (next: ReadonlySet<string>) => void;
}

export function TagFilter({ tags, selected, hitCount, open, onOpenChange, onChange }: Props) {
  const active = selected.size > 0;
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
        {active ? `タグ ${selected.size}・ヒット ${hitCount}` : "タグ"}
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
              {active ? `ヒット ${hitCount} 個` : "タグを選ぶと絞り込みます(どれかを持つ遺伝子)"}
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
          <ul className="tag-list">
            {tags.map((t) => (
              <li key={t.tag}>
                <button
                  type="button"
                  className="tag-chip"
                  data-tag={t.tag}
                  aria-pressed={selected.has(t.tag)}
                  onClick={() => toggle(t.tag)}
                >
                  {t.tag} <span className="tag-chip-count">{t.count}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
