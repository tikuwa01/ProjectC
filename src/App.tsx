import { useEffect, useMemo, useState } from "react";
import { Credits } from "./Credits";
import { MapView } from "./map/MapView";
import { loadAppData } from "./model/data";
import { layoutList, listPerRow } from "./model/layout";
import { supabaseConfig } from "./model/supabase";

/** 一覧の1行の最大数(画面の幅で 3 か 5。SPEC.md 4章)。幅がまたいだときだけ変わる */
function useListPerRow(): number {
  const [perRow, setPerRow] = useState(() => listPerRow(window.innerWidth));
  useEffect(() => {
    const onResize = () => setPerRow(listPerRow(window.innerWidth));
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return perRow;
}

export function App() {
  const data = useMemo(() => loadAppData(), []);
  const perRow = useListPerRow();
  const bacteria = useMemo(() => layoutList(data.strains, perRow), [data, perRow]);

  return (
    <>
      {/* 1行の数が変わると一覧の座標が変わるので、地図を作り直して URL の場所を開き直す */}
      <MapView key={perRow} bacteria={bacteria} strains={data.strains} genes={data.genes} />
      <div className="build-info" data-testid="build-info" data-map-avoid>
        <Credits />
        {__BUILD_INFO__}
        {/* 保存先(Supabase)の設定がないビルドか(Cloudflare のビルドの変数が入っているかを、画面で確かめるため) */}
        {supabaseConfig() ? "" : " · 保存先なし"}
      </div>
    </>
  );
}
