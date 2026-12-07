// 表示名の一括切り替え(F-06。SPEC.md 4章)の操作部分。「タグ」の右隣のボタンと、その下に一時的に出る選択肢。
// 選ぶ・外を押すと閉じる(Esc は MapView が、決まった順番で閉じる。DESIGN.md 4.6.6)。

import { useEffect, useRef } from "react";
import { DISPLAY_MODES, type DisplayMode, displayModeLabel } from "./displayName";

interface Props {
  mode: DisplayMode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChange: (mode: DisplayMode) => void;
}

export function DisplayNameSwitch({ mode, open, onOpenChange, onChange }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  // 外を押したら閉じる
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) onOpenChange(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open, onOpenChange]);
  return (
    <div className="display-switch" ref={wrapRef}>
      <button
        type="button"
        className="display-button"
        data-testid="display-button"
        data-map-avoid
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => onOpenChange(!open)}
      >
        名前: {displayModeLabel(mode)}
      </button>
      {open && (
        <div className="display-menu" role="menu" aria-label="地図の上の名前" data-testid="display-menu">
          {DISPLAY_MODES.map((d) => (
            <button
              key={d.mode}
              type="button"
              role="menuitemradio"
              aria-checked={d.mode === mode}
              className="display-option"
              data-mode={d.mode}
              onClick={() => {
                onChange(d.mode);
                onOpenChange(false);
              }}
            >
              {d.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
