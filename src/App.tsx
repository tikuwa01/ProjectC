import { useMemo } from "react";
import { Credits } from "./Credits";
import { MapView } from "./map/MapView";
import { loadAppData } from "./model/data";
import { layoutList } from "./model/layout";
import { supabaseConfig } from "./model/supabase";

export function App() {
  const { strains, genes, bacteria } = useMemo(() => {
    const data = loadAppData();
    return { strains: data.strains, genes: data.genes, bacteria: layoutList(data.strains) };
  }, []);

  return (
    <>
      <MapView bacteria={bacteria} strains={strains} genes={genes} />
      <div className="build-info" data-testid="build-info" data-map-avoid>
        <Credits />
        {__BUILD_INFO__}
        {/* 保存先(Supabase)の設定がないビルドか(Cloudflare のビルドの変数が入っているかを、画面で確かめるため) */}
        {supabaseConfig() ? "" : " · 保存先なし"}
      </div>
    </>
  );
}
