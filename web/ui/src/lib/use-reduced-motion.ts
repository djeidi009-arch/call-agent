"use client";

import { useSyncExternalStore } from "react";

// @iminovart/ui use-reduced-motion

// Отдельно от lib/utils: utils (cn) импортируют серверные компоненты, а хук там ломает сборку Next.js.

const reducedMotionQuery = "(prefers-reduced-motion: reduce)";

function subscribeReducedMotion(onChange: () => void) {
  if (typeof window === "undefined" || !window.matchMedia) return () => {};
  const mq = window.matchMedia(reducedMotionQuery);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

/** true, если пользователь просил меньше движения: анимации, которые CSS базового слоя не гасит (Recharts, SVG). */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => (typeof window !== "undefined" && window.matchMedia ? window.matchMedia(reducedMotionQuery).matches : false),
    () => true,
  );
}
