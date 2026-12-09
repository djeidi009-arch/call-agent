import { useEffect, useState } from "react";

export type Theme = "light" | "dark";
const KEY = "reshala:theme";

export function initTheme() {
  let t: Theme = "light";
  try { if (localStorage.getItem(KEY) === "dark") t = "dark"; } catch { /* storage may be blocked */ }
  document.documentElement.dataset.theme = t;
}

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(() => (document.documentElement.dataset.theme === "dark" ? "dark" : "light"));
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem(KEY, theme); } catch { /* ignore */ }
  }, [theme]);
  return [theme, setTheme] as const;
}
