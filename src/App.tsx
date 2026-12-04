import { useMemo } from "react";
import { MapView } from "./map/MapView";
import { loadAppData } from "./model/data";
import { layoutList } from "./model/layout";

export function App() {
  const { strains, genes, bacteria } = useMemo(() => {
    const data = loadAppData();
    return { strains: data.strains, genes: data.genes, bacteria: layoutList(data.strains) };
  }, []);

  return (
    <>
      <MapView bacteria={bacteria} strains={strains} genes={genes} />
      <div className="build-info" data-testid="build-info">
        {__BUILD_INFO__}
      </div>
    </>
  );
}
