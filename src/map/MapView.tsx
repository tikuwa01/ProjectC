import { select } from "d3-selection";
import { zoom, type ZoomBehavior, zoomIdentity } from "d3-zoom";
import { useEffect, useRef, useState } from "react";
import type { GeneStore } from "../model/geneStore";
import type { BacteriumLayout } from "../model/layout";
import type { Strain } from "../model/types";
import { type Camera, fitBounds, type Point, screenToWorld, unionBoxes, worldToScreen, ZOOM_RANGE } from "./camera";
import { drawScene, type SceneInfo } from "./drawScene";
import { bacteriumAt } from "./hitTest";

export const PLACEHOLDER_MESSAGE = "この細菌のデータは準備中です";
const MESSAGE_MS = 2500;
const FIT_PADDING = 32;

interface Props {
  bacteria: BacteriumLayout[];
  strains: Strain[];
  genes: GeneStore;
}

interface Message {
  x: number;
  y: number;
  key: number;
}

/**
 * 地図(1枚のキャンバス)。カメラは d3-zoom が持ち、変わるたびに1コマだけ描き直す。
 * 操作: ドラッグでパン、ホイール・ピンチでズーム、ダブルクリック・ダブルタップで2倍(DESIGN.md 4.3)。
 */
export function MapView({ bacteria, strains, genes }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const labelsRef = useRef<HTMLUListElement>(null);
  const scaleRef = useRef<HTMLDivElement>(null);
  const [message, setMessage] = useState<Message | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const world = unionBoxes(bacteria.map((b) => b.body));
    const margin = Math.max(world.width, world.height) * 2;
    let camera: Camera = { x: 0, y: 0, k: 1 };
    let fitK = 1;
    let size = { width: 0, height: 0 };
    let frame = 0;
    let fitted = false;

    const draw = () => {
      frame = 0;
      const ctx = canvas.getContext("2d");
      if (!ctx || size.width === 0) return;
      const dpr = window.devicePixelRatio || 1;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const info = drawScene(ctx, { bacteria, strains, genes }, camera, size);
      publish(info);
      // テストと読み上げ用: カメラと、各細菌の画面上の位置
      canvas.dataset.camera = `${camera.x},${camera.y},${camera.k}`;
      canvas.dataset.fitK = String(fitK);
      listRef.current?.querySelectorAll<HTMLLIElement>("li").forEach((li, i) => {
        const b = bacteria[i];
        if (!b) return;
        const tl = worldToScreen(camera, { x: b.body.x, y: b.body.y });
        li.dataset.body = [tl.x, tl.y, b.body.width * camera.k, b.body.height * camera.k].join(",");
        const chr = b.rings[0];
        if (chr) {
          const c = worldToScreen(camera, { x: chr.cx, y: chr.cy });
          li.dataset.chromosome = [c.x, c.y, chr.r * camera.k].join(",");
        }
        // すべての環(プラスミドの枠を含む)。「id,cx,cy,r」を「;」でつなぐ
        li.dataset.rings = b.rings
          .map((r) => {
            const c = worldToScreen(camera, { x: r.cx, y: r.cy });
            return [r.repliconId, c.x, c.y, r.r * camera.k].join(",");
          })
          .join(";");
      });
    };
    // 描いた結果を、縮尺バーと見えない一覧(読み上げ・テスト用)へ
    const publish = (info: SceneInfo) => {
      const bar = scaleRef.current;
      if (bar) {
        const s = info.scaleBar;
        bar.hidden = !s;
        if (s) {
          bar.style.opacity = String(s.alpha);
          bar.dataset.ring = s.ringName;
          (bar.querySelector(".scale-bar-line") as HTMLElement).style.width = `${s.px}px`;
          // 縦のバー(縦横の縮尺は同じなので、横と同じ長さ。SPEC.md 7章)。角(横のバーの左下)から測る
          // ので、横のバーの高さ(6px。styles.css)の分だけ短くする
          (bar.querySelector(".scale-bar-vline") as HTMLElement).style.height = `${Math.max(0, s.px - 6)}px`;
          (bar.querySelector(".scale-bar-text") as HTMLElement).textContent = `${s.text}（${s.ringName}）`;
        }
      }
      const ul = labelsRef.current;
      if (ul) {
        const items = [
          ...info.labels.map((l) => {
            const li = document.createElement("li");
            li.textContent = l.symbols.join("、");
            li.dataset.kind = "label";
            li.dataset.text = l.text;
            li.dataset.replicon = l.repliconId;
            li.dataset.symbols = l.symbols.join(",");
            li.dataset.starts = l.starts.join(",");
            li.dataset.box = [l.box.x, l.box.y, l.box.width, l.box.height].join(",");
            li.dataset.ringCenter = [l.ringCenter.x, l.ringCenter.y].join(",");
            return li;
          }),
          ...info.notes.map((n) => {
            const li = document.createElement("li");
            li.textContent = n.text;
            li.dataset.kind = "note";
            li.dataset.replicon = n.repliconId;
            li.dataset.pos = [n.x, n.y].join(",");
            return li;
          }),
        ];
        ul.replaceChildren(...items);
      }
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(draw);
    };

    const behavior: ZoomBehavior<HTMLCanvasElement, unknown> = zoom<HTMLCanvasElement, unknown>().on("zoom", (e) => {
      camera = { x: e.transform.x, y: e.transform.y, k: e.transform.k };
      schedule();
    });
    const sel = select(canvas);
    sel.call(behavior);
    const setCamera = (c: Camera) => behavior.transform(sel, zoomIdentity.translate(c.x, c.y).scale(c.k));

    const resize = () => {
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (width === 0 || height === 0) return;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      const prevCenter = size.width ? screenToWorld(camera, { x: size.width / 2, y: size.height / 2 }) : null;
      size = { width, height };
      fitK = fitBounds(world, size, FIT_PADDING).k;
      behavior
        .scaleExtent([fitK * ZOOM_RANGE.min, fitK * ZOOM_RANGE.max])
        // 一覧の外に大きく迷い出ないように。余白は一覧の幅の2倍を上下左右に同じだけ足す
        // (縦長のスマートフォンの画面でも、上下にパンできるように)
        .translateExtent([
          [world.x - margin, world.y - margin],
          [world.x + world.width + margin, world.y + world.height + margin],
        ]);
      if (!fitted || !prevCenter) {
        fitted = true;
        setCamera(fitBounds(world, size, FIT_PADDING));
      } else {
        // 画面の中心にあった場所を、新しい画面の中心に保つ
        setCamera({ k: camera.k, x: width / 2 - prevCenter.x * camera.k, y: height / 2 - prevCenter.y * camera.k });
      }
      draw();
    };

    // 準備中の枠に触れたとき(クリック・タップ・マウスを乗せたとき)
    let hideTimer = 0;
    let hovered: string | null = null;
    const placeholderAt = (p: Point) => {
      const b = bacteriumAt(bacteria, screenToWorld(camera, p));
      return b && !b.available ? b : undefined;
    };
    const show = (p: Point) => {
      setMessage({ x: p.x, y: p.y, key: Date.now() });
      window.clearTimeout(hideTimer);
      hideTimer = window.setTimeout(() => setMessage(null), MESSAGE_MS);
    };
    const local = (e: MouseEvent): Point => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const onClick = (e: MouseEvent) => {
      const p = local(e);
      if (placeholderAt(p)) show(p);
    };
    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || e.buttons !== 0) return;
      const p = local(e);
      const b = placeholderAt(p);
      if (b && hovered !== b.strainId) show(p);
      hovered = b?.strainId ?? null;
    };
    canvas.addEventListener("click", onClick);
    canvas.addEventListener("pointermove", onPointerMove);

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();
    return () => {
      observer.disconnect();
      sel.on(".zoom", null);
      canvas.removeEventListener("click", onClick);
      canvas.removeEventListener("pointermove", onPointerMove);
      window.clearTimeout(hideTimer);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [bacteria, strains, genes]);

  const names = new Map(strains.map((s) => [s.id, s.displayName]));
  return (
    <>
      <canvas ref={canvasRef} className="map" data-testid="map" aria-label="ゲノムの地図" />
      <ul ref={listRef} className="sr-only" aria-label="細菌の一覧" data-testid="bacteria">
        {bacteria.map((b) => (
          <li key={b.strainId} data-strain={b.strainId}>
            {names.get(b.strainId)}
            {b.available ? "" : `(${PLACEHOLDER_MESSAGE})`}
          </li>
        ))}
      </ul>
      <ul ref={labelsRef} className="sr-only" aria-label="地図の上の遺伝子" data-testid="gene-labels" />
      <div ref={scaleRef} className="scale-bar" data-testid="scale-bar" hidden>
        <div className="scale-bar-vline" data-testid="scale-bar-vertical" />
        <div className="scale-bar-line" data-testid="scale-bar-horizontal" />
        <div className="scale-bar-text" />
      </div>
      <div className="map-message-area" role="status" aria-live="polite">
        {message && (
          <div
            key={message.key}
            className="map-message"
            data-testid="placeholder-message"
            style={{
              left: Math.min(Math.max(message.x, 120), window.innerWidth - 120),
              top: Math.max(message.y - 44, 8),
            }}
          >
            {PLACEHOLDER_MESSAGE}
          </div>
        )}
      </div>
    </>
  );
}
