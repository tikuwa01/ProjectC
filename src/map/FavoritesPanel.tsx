// お気に入りと個人メモ(F-11・F-12。SPEC.md 4章、DESIGN.md 4.8)の「★」ボタンと窓。
// 左上の0段目の右に「★」。押すと、パソコンは左の小窓、スマートフォンは下のシート(タグの一覧と同じ場所)。
// 中身はこのブラウザだけに保存している。書き出し・読み込みはファイルで、通信しない。

import { useRef } from "react";
import type { Favorite, PersonalData } from "../personal/favorites";
import type { StoreProblem } from "../personal/store";
import type { Strain } from "../model/types";

/** 窓の要素の id(地図が、窓の覆う分を測るため) */
export const FAVORITES_PANEL_ID = "favorites-panel";

export const BACKUP_NOTE =
  "このブラウザの中だけに保存しています。ブラウザのデータを消すと失われます。ときどき書き出してください。";

export const PROBLEM_TEXT: Record<Exclude<StoreProblem, null>, string> = {
  unavailable: "このブラウザでは保存できません(プライベートブラウズなど)。変えた内容は残りません。",
  broken: "前に保存した内容が読めなかったため、空から始めました(元の内容は消さずに残しています)。",
  quota: "ブラウザの保存の容量がいっぱいで、保存できませんでした。メモを短くするか、書き出してから外してください。",
};

interface Props {
  data: PersonalData;
  problem: StoreProblem;
  strains: readonly Strain[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onGo: (f: Favorite) => void;
  onRemove: (f: Favorite) => void;
  onExport: () => void;
  onImport: (file: File) => void;
  /** 読み込みの結果など(読み上げにも伝える) */
  notice: string | null;
}

/** 最後に書き出した日(見ている人の時刻で) */
export function exportedText(iso: string | null): string {
  if (!iso) return "まだ書き出していません";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "まだ書き出していません";
  return `最後に書き出した日: ${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
}

const firstLine = (memo: string) =>
  memo
    .split("\n")
    .find((l) => l.trim() !== "")
    ?.trim() ?? "";

export function FavoritesButton({
  count,
  dirty,
  open,
  onOpenChange,
}: {
  count: number;
  dirty: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <button
      type="button"
      className={`favorites-button${open ? " favorites-button-open" : ""}`}
      data-testid="favorites-button"
      data-personal-ui
      data-map-avoid
      aria-expanded={open}
      aria-controls={FAVORITES_PANEL_ID}
      aria-label={`お気に入りとメモ(${count} 件${dirty ? "、書き出していない変更あり" : ""})`}
      title="お気に入りとメモ"
      onClick={() => onOpenChange(!open)}
    >
      <span aria-hidden="true">★</span>
      {count > 0 && (
        <span className="favorites-count" data-testid="favorites-count" aria-hidden="true">
          {count}
        </span>
      )}
      {dirty && <span className="favorites-dirty" data-testid="favorites-dirty" aria-hidden="true" />}
    </button>
  );
}

export function FavoritesPanel({
  data,
  problem,
  strains,
  open,
  onOpenChange,
  onGo,
  onRemove,
  onExport,
  onImport,
  notice,
}: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  if (!open) return null;
  const items = [...data.items.values()];
  const order = new Map(strains.map((s) => [s.id, s.displayOrder]));
  const groups = [...new Set(items.map((f) => f.strainId))]
    .filter((id) => order.has(id))
    .sort((a, b) => order.get(a)! - order.get(b)!)
    .map((id) => ({
      strain: strains.find((s) => s.id === id)!,
      items: items.filter((f) => f.strainId === id).sort((a, b) => a.addedAt.localeCompare(b.addedAt)),
    }));
  const unknown = items.filter((f) => !order.has(f.strainId)).length;
  return (
    <section
      id={FAVORITES_PANEL_ID}
      className="tag-panel favorites-panel"
      data-testid="favorites-panel"
      data-personal-ui
      data-map-avoid
      aria-label="お気に入りとメモ"
    >
      <div className="tag-panel-head">
        <h2 className="favorites-title">★ お気に入り {items.length} 件</h2>
        <button
          type="button"
          className="tag-panel-close"
          data-testid="favorites-close"
          aria-label="閉じる"
          onClick={() => onOpenChange(false)}
        >
          ×
        </button>
      </div>
      <p className="favorites-backup" data-testid="favorites-backup">
        {BACKUP_NOTE}
        <br />
        <span data-testid="favorites-exported">{exportedText(data.lastExportAt)}</span>
        {data.dirty && items.length > 0 && <strong>(書き出していない変更があります)</strong>}
      </p>
      <div className="favorites-actions">
        <button type="button" data-testid="favorites-export" disabled={items.length === 0} onClick={onExport}>
          書き出す
        </button>
        <button type="button" data-testid="favorites-import" onClick={() => fileRef.current?.click()}>
          読み込む
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          data-testid="favorites-file"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onImport(f);
            e.target.value = "";
          }}
        />
      </div>
      <div role="status" aria-live="polite" className="favorites-notice" data-testid="favorites-notice">
        {problem ? PROBLEM_TEXT[problem] : notice}
      </div>
      {items.length === 0 ? (
        <p className="tag-panel-note" data-testid="favorites-empty">
          遺伝子の詳細の「☆」で、お気に入りにできます。お気に入りにすると、自分だけのメモも書けます。
        </p>
      ) : (
        groups.map((g) => (
          <section key={g.strain.id} className="favorites-group" aria-label={g.strain.displayName}>
            <h3 className="favorites-strain">
              {g.strain.displayName}({g.items.length})
            </h3>
            <ul className="favorites-list">
              {g.items.map((f) => {
                const line = firstLine(f.memo);
                return (
                  <li key={`${f.strainId}|${f.locusTag}`} className="favorites-item" data-locus={f.locusTag}>
                    <button type="button" className="favorites-go" data-testid="favorites-go" onClick={() => onGo(f)}>
                      <span className="favorites-symbol">{f.symbol || f.locusTag}</span>
                      <span className="favorites-locus">{f.locusTag}</span>
                      {line && <span className="favorites-memo">{line}</span>}
                    </button>
                    <button
                      type="button"
                      className="favorites-remove"
                      data-testid="favorites-remove"
                      aria-label={`${f.symbol || f.locusTag} をお気に入りから外す`}
                      onClick={() => onRemove(f)}
                    >
                      外す
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}
      {unknown > 0 && (
        <p className="tag-panel-note" data-testid="favorites-unknown">
          この画面にない株のお気に入りが {unknown} 件あります(消さずに残し、書き出しにも入ります)。
        </p>
      )}
    </section>
  );
}
