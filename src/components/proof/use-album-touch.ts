import { useEffect, useRef, type RefObject } from "react";

export function useAlbumTouch(
  viewport: RefObject<HTMLDivElement | null>,
  index: number,
  count: number,
  zoom: number,
  onZoom: (z: number) => void,
  onMove: (i: number) => void,
) {
  const gesture = useRef({
    x: 0,
    y: 0,
    distance: 0,
    scale: 1,
    swipe: false,
    suppressUntil: 0,
  });
  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const g = gesture.current;
    const distance = (t: TouchList) =>
      Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    function start(e: TouchEvent) {
      const t = e.touches;
      g.swipe = t.length === 1 && zoom === 1;
      g.x = t[0].clientX;
      g.y = t[0].clientY;
      g.distance = t.length === 2 ? distance(t) : 0;
      g.scale = zoom;
    }
    function move(e: TouchEvent) {
      if (e.touches.length === 2 && g.distance) {
        if (e.cancelable) e.preventDefault();
        const z = Math.max(
          1,
          Math.min(3, (g.scale * distance(e.touches)) / g.distance),
        );
        onZoom(Math.round(z * 100) / 100);
      } else if (
        e.touches.length === 1 &&
        Math.abs(e.touches[0].clientY - g.y) > 40
      )
        g.swipe = false;
    }
    function end(e: TouchEvent) {
      const t = e.changedTouches[0];
      const dx = t.clientX - g.x;
      if (
        g.swipe &&
        Math.abs(dx) > 55 &&
        Math.abs(dx) > 2 * Math.abs(t.clientY - g.y)
      ) {
        const next = index + (dx < 0 ? 1 : -1);
        if (next >= 0 && next < count) onMove(next);
        g.suppressUntil = Date.now() + 400;
      }
      if (g.distance) g.suppressUntil = Date.now() + 400;
      g.swipe = false;
    }
    function cancel() {
      g.swipe = false;
      g.distance = 0;
    }
    function click(e: MouseEvent) {
      if (e.detail && Date.now() < g.suppressUntil) {
        e.preventDefault();
        e.stopPropagation();
      }
    }
    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchmove", move, { passive: false });
    el.addEventListener("touchend", end);
    el.addEventListener("touchcancel", cancel);
    el.addEventListener("click", click, true);
    return () => {
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchmove", move);
      el.removeEventListener("touchend", end);
      el.removeEventListener("touchcancel", cancel);
      el.removeEventListener("click", click, true);
    };
  }, [viewport, index, count, zoom, onZoom, onMove]);
}
