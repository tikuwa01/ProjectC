import { useMemo } from "react";
import { MapView } from "./map/MapView";
import { loadAppData } from "./model/data";
import { layoutList } from "./model/layout";

export function App() {
  const { strains, bacteria } = useMemo(() => {
    const data = loadAppData();
    return { strains: data.strains, bacteria: layoutList(data.strains) };
  }, []);

  return (
    <>
      <MapView bacteria={bacteria} strains={strains} />
      <div className="build-info" data-testid="build-info">
        {__BUILD_INFO__}
      </div>
    </>
  );
}
