import { useEffect, useRef } from "react";

/**
 * T1 の最小の画面: 画面いっぱいのキャンバスに「準備中」を描く。
 * 地図の描画は T3 以降で、この上に作る。
 */
export function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const draw = () => {
      const dpr = window.devicePixelRatio || 1;
      const { clientWidth: w, clientHeight: h } = canvas;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "#1f2937";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "600 20px system-ui, sans-serif";
      ctx.fillText("ProjectC 準備中", w / 2, h / 2 - 12);
      ctx.fillStyle = "#6b7280";
      ctx.font = "14px system-ui, sans-serif";
      ctx.fillText("細菌ゲノム・プラスミド探索ビューア(仮)", w / 2, h / 2 + 16);
    };

    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    window.addEventListener("resize", draw);
    draw();
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", draw);
    };
  }, []);

  return (
    <>
      <canvas ref={canvasRef} className="map" data-testid="map" aria-label="ゲノムの地図" />
      <div className="build-info" data-testid="build-info">
        {__BUILD_INFO__}
      </div>
    </>
  );
}
