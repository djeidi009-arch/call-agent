import { useEffect, useRef } from "react";

/**
 * Бегущая звезда по рамке кнопки (по параметрам React Bits «Star Border»: одна звезда, шлейф 30 % рамки,
 * свечение 0.6, оборот за 5 с, подсветка при наведении, вспышка от клика). Рисуется на canvas с запасом под свечение.
 * Исходник из React Bits пришёл обрезанным, поэтому эффект собран заново по списку параметров.
 */
const BLEED = 16;
const DURATION = 5;
const TRAIL = 0.3;
const GLOW = 0.6;
const RADIUS = 14;
const TAU = Math.PI * 2;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function StarBorder() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    const host = cv?.parentElement;
    const ctx = cv?.getContext("2d");
    if (!cv || !host || !ctx) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const cs = getComputedStyle(cv);
    const color = cs.color;
    const bright = cs.getPropertyValue("--iv-color-on-primary") || color;

    let w = 0, h = 0, dpr = 1, r = RADIUS, perim = 1;
    const fit = () => {
      dpr = window.devicePixelRatio || 1;
      w = host.offsetWidth; h = host.offsetHeight;
      r = Math.min(RADIUS, h / 2, w / 2);
      perim = 2 * (w - 2 * r) + 2 * (h - 2 * r) + TAU * r;
      cv.style.width = `${w + 2 * BLEED}px`; cv.style.height = `${h + 2 * BLEED}px`;
      cv.style.left = `${-BLEED}px`; cv.style.top = `${-BLEED}px`;
      cv.width = Math.round((w + 2 * BLEED) * dpr);
      cv.height = Math.round((h + 2 * BLEED) * dpr);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(host);

    // Точка на скруглённом прямоугольнике по длине пути s, по часовой стрелке от верхней грани.
    const point = (sRaw: number): [number, number] => {
      let s = ((sRaw % perim) + perim) % perim;
      const top = w - 2 * r, side = h - 2 * r, arc = (Math.PI / 2) * r;
      if (s < top) return [BLEED + r + s, BLEED];
      s -= top;
      if (s < arc) { const a = -Math.PI / 2 + s / r; return [BLEED + w - r + Math.cos(a) * r, BLEED + r + Math.sin(a) * r]; }
      s -= arc;
      if (s < side) return [BLEED + w, BLEED + r + s];
      s -= side;
      if (s < arc) { const a = s / r; return [BLEED + w - r + Math.cos(a) * r, BLEED + h - r + Math.sin(a) * r]; }
      s -= arc;
      if (s < top) return [BLEED + w - r - s, BLEED + h];
      s -= top;
      if (s < arc) { const a = Math.PI / 2 + s / r; return [BLEED + r + Math.cos(a) * r, BLEED + h - r + Math.sin(a) * r]; }
      s -= arc;
      if (s < side) return [BLEED, BLEED + h - r - s];
      s -= side;
      const a = Math.PI + s / r;
      return [BLEED + r + Math.cos(a) * r, BLEED + r + Math.sin(a) * r];
    };

    const trail = (head: number, len: number, alpha: number, width: number, blur: number, sign = 1) => {
      const steps = 48;
      ctx.lineCap = "round";
      ctx.shadowColor = color;
      ctx.shadowBlur = blur;
      for (let i = 0; i < steps; i++) {
        const a = head - sign * (i / steps) * len, b = head - sign * ((i + 1) / steps) * len;
        const [x1, y1] = point(a), [x2, y2] = point(b);
        ctx.globalAlpha = alpha * (1 - i / steps) ** 1.6;
        ctx.lineWidth = width;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      }
    };

    let boost = 0, boostTarget = 0;
    const on = () => { boostTarget = 1; };
    const off = () => { boostTarget = 0; };
    let pulse: { s: number; t: number } | null = null;
    const down = (e: PointerEvent) => {
      const rect = host.getBoundingClientRect();
      const px = e.clientX - rect.left + BLEED, py = e.clientY - rect.top + BLEED;
      let best = 0, bd = Infinity;
      for (let i = 0; i < 160; i++) {
        const s = (i / 160) * perim, [x, y] = point(s), d = (x - px) ** 2 + (y - py) ** 2;
        if (d < bd) { bd = d; best = s; }
      }
      pulse = { s: best, t: performance.now() };
    };
    host.addEventListener("pointerenter", on);
    host.addEventListener("pointerleave", off);
    host.addEventListener("focus", on);
    host.addEventListener("blur", off);
    host.addEventListener("pointerdown", down);

    let last = performance.now();
    let raf = 0;
    const frame = (now: number) => {
      const dt = now - last; last = now;
      boost += (boostTarget - boost) * clamp(dt / 160, 0, 1);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w + 2 * BLEED, h + 2 * BLEED);

      // Спокойная рамка, по которой бежит звезда.
      ctx.globalAlpha = 0.18;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.shadowBlur = 0;
      ctx.beginPath(); ctx.roundRect(BLEED + 0.5, BLEED + 0.5, w - 1, h - 1, r); ctx.stroke();

      const head = reduce ? 0.25 * perim : ((now / 1000) / DURATION) * perim;
      const blur = 14 * GLOW * (1 + boost * 0.9);
      ctx.strokeStyle = color; ctx.fillStyle = color;
      trail(head, TRAIL * perim, 0.95 + boost * 0.05, 2, blur);
      const [hx, hy] = point(head);
      ctx.globalAlpha = 1; ctx.shadowBlur = blur * 1.4;
      ctx.beginPath(); ctx.arc(hx, hy, 2.2 + boost * 0.6, 0, TAU); ctx.fillStyle = bright; ctx.fill();

      if (pulse) {
        const k = (now - pulse.t) / 900;
        if (k >= 1 || reduce) pulse = null;
        else {
          const spread = (perim / 2) * (1 - (1 - k) ** 2);
          ctx.strokeStyle = color; ctx.shadowColor = color;
          for (const dir of [1, -1]) trail(pulse.s + dir * spread, perim * 0.12, (1 - k) * 0.9, 2, 12, dir);
        }
      }
      ctx.globalAlpha = 1; ctx.shadowBlur = 0;
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf); ro.disconnect();
      host.removeEventListener("pointerenter", on); host.removeEventListener("pointerleave", off);
      host.removeEventListener("focus", on); host.removeEventListener("blur", off);
      host.removeEventListener("pointerdown", down);
    };
  }, []);

  return <canvas ref={ref} aria-hidden="true" className="pointer-events-none absolute text-accent" />;
}
