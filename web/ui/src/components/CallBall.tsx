import { useEffect, useRef, type RefObject } from "react";
import type { Status } from "@/lib/api";
import type { AgentState } from "@/lib/hooks";

/**
 * Живой шар звонка из фиолетовых точек. Пока идут гудки, точки слетаются с краёв области в
 * вертикальный вращающийся шар по центру; когда трубку взяли, шар уменьшается и улетает в слот
 * слева от заголовка и там пульсирует: сильнее, когда говорит агент.
 * Рисуется на одном canvas поверх области звонка, мышь не перехватывает.
 */
const N = 260;
const FLY_MS = 1500;
const TRAVEL_MS = 1000;

type Dot = { x: number; y: number; z: number; sx: number; sy: number; delay: number };

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const clamp = (v: number) => Math.min(1, Math.max(0, v));

export function CallBall({ status, agent, slotRef }: { status: Status; agent: AgentState; slotRef: RefObject<HTMLElement | null> }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef({ status, agent });
  live.current = { status, agent };

  useEffect(() => {
    const cv = canvas.current;
    const ctx = cv?.getContext("2d");
    if (!cv || !ctx) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const startBig = live.current.status === "starting" || live.current.status === "dialing";
    const color = getComputedStyle(cv).getPropertyValue("color");

    let w = 0, h = 0, dpr = 1;
    const fit = () => {
      const r = cv.getBoundingClientRect();
      dpr = window.devicePixelRatio || 1;
      w = r.width; h = r.height;
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(cv);

    // Fibonacci sphere: ровно распределённые точки.
    const dots: Dot[] = Array.from({ length: N }, (_, i) => {
      const y = 1 - (2 * (i + 0.5)) / N;
      const r = Math.sqrt(1 - y * y);
      const a = i * 2.399963;
      const side = Math.floor(Math.random() * 4);
      const t = Math.random();
      return {
        x: Math.cos(a) * r, y, z: Math.sin(a) * r,
        sx: side === 0 ? -0.1 : side === 1 ? 1.1 : t,
        sy: side === 2 ? -0.1 : side === 3 ? 1.1 : t,
        delay: Math.random() * 0.45,
      };
    });

    const t0 = performance.now();
    let last = t0;
    let travel = startBig ? 0 : 1; // 0 — большой шар в центре, 1 — маленький в слоте
    let angle = 0;
    let energy = 0;
    let raf = 0;

    const frame = (now: number) => {
      const dt = Math.min(64, now - last);
      last = now;
      const { status: st, agent: ag } = live.current;
      const big = st === "starting" || st === "dialing";
      const running = big || st === "live";
      travel = clamp(travel + ((big ? -1 : 1) * dt) / (reduce ? 1 : TRAVEL_MS));
      angle += dt * (big ? 0.0011 : 0.0006) * (reduce ? 0 : 1);
      const target = ag?.state === "speaking" ? (ag.role === "caller" ? 1 : 0.55) : 0;
      energy += (target - energy) * Math.min(1, dt / 120);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      if (!running) { raf = requestAnimationFrame(frame); return; }

      const cvr = cv.getBoundingClientRect();
      const slot = slotRef.current?.getBoundingClientRect();
      const bigR = Math.min(112, Math.min(w, h) * 0.2);
      const smallR = slot ? slot.width / 2 : 20;
      const sc = slot ? { x: slot.left - cvr.left + slot.width / 2, y: slot.top - cvr.top + slot.height / 2 } : { x: 28, y: 28 };
      const e = ease(travel);
      const cx = (w / 2) + (sc.x - w / 2) * e;
      const cy = (h / 2 + bigR * 0.4) + (sc.y - (h / 2 + bigR * 0.4)) * e;
      const pulse = 1 + (reduce ? 0 : Math.sin(now / (ag?.state === "speaking" ? 150 : 700)) * (0.03 + energy * 0.09));
      const R = (bigR + (smallR - bigR) * e) * pulse;
      const tilt = 0.35;
      const ca = Math.cos(angle), sa = Math.sin(angle), ct = Math.cos(tilt), st2 = Math.sin(tilt);

      ctx.fillStyle = color;
      for (const d of dots) {
        const fly = reduce ? 1 : easeOut(clamp((now - t0 - d.delay * FLY_MS) / FLY_MS)) ;
        const x1 = d.x * ca + d.z * sa;
        const z1 = -d.x * sa + d.z * ca;
        const y2 = d.y * ct - z1 * st2;
        const z2 = d.y * st2 + z1 * ct;
        const px = cx + x1 * R, py = cy + y2 * R;
        const x = (d.sx * w) + (px - d.sx * w) * fly;
        const y = (d.sy * h) + (py - d.sy * h) * fly;
        const depth = (z2 + 1) / 2; // 0 — дальняя сторона, 1 — ближняя
        const rad = Math.max(0.9, R * 0.028 * (0.55 + depth * 0.7)) * (0.6 + 0.4 * fly);
        ctx.globalAlpha = (0.25 + depth * 0.75) * (0.35 + 0.65 * fly);
        ctx.beginPath();
        ctx.arc(x, y, rad, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [slotRef]);

  return <canvas ref={canvas} aria-hidden="true" className="pointer-events-none absolute inset-0 size-full text-accent" />;
}
