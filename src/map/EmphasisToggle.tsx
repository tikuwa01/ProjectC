// 遺伝子強調モード(F-10。SPEC.md 4章)の切り替え。左上の0段目の「通常 | 遺伝子強調」の2つ並びのボタン。
// 一覧・株・遺伝子のどの視点でも出す(段が出たり消えたりして、下の段の位置が動かないように)。

interface Props {
  emphasized: boolean;
  onChange: (emphasized: boolean) => void;
}

export function EmphasisToggle({ emphasized, onChange }: Props) {
  return (
    <div className="mode-row" role="group" aria-label="地図の表示モード" data-testid="emphasis-toggle" data-map-avoid>
      {(
        [
          [false, "通常"],
          [true, "遺伝子強調"],
        ] as const
      ).map(([value, label]) => (
        <button
          key={label}
          type="button"
          className="mode-option"
          data-testid={value ? "mode-emphasis" : "mode-normal"}
          aria-pressed={emphasized === value}
          onClick={() => {
            if (emphasized !== value) onChange(value);
          }}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
