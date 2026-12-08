import { useEffect, useState } from "react";

/** Who the agent speaks as and which voices it uses: set once in «Настройки», used by every call. */
export type Settings = { caller_name: string; caller_voice: string; callee_voice: string };

const KEY = "reshala:settings";
export const SETTINGS_DEFAULTS: Settings = { caller_name: "Nikita", caller_voice: "Puck", callee_voice: "Kore" };

export function loadSettings(): Settings {
  try { return { ...SETTINGS_DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") }; } catch { return SETTINGS_DEFAULTS; }
}

export function saveSettings(s: Settings) {
  localStorage.setItem(KEY, JSON.stringify(s));
  dispatchEvent(new Event("reshala:settings"));
}

export function useSettings(): Settings {
  const [s, setS] = useState(loadSettings);
  useEffect(() => {
    const on = () => setS(loadSettings());
    addEventListener("reshala:settings", on);
    addEventListener("storage", on);
    return () => { removeEventListener("reshala:settings", on); removeEventListener("storage", on); };
  }, []);
  return s;
}

// Gemini voice styles, as Google describes them, so the list is not just star names.
export const VOICE_STYLE: Record<string, string> = {
  Zephyr: "яркий", Puck: "бодрый", Charon: "деловой", Kore: "уверенный", Fenrir: "живой",
  Leda: "молодой", Orus: "твёрдый", Aoede: "лёгкий", Callirrhoe: "спокойный", Autonoe: "яркий",
  Enceladus: "с придыханием", Iapetus: "чёткий", Umbriel: "спокойный", Algieba: "мягкий",
  Despina: "мягкий", Erinome: "чёткий", Algenib: "с хрипотцой", Rasalgethi: "деловой",
  Laomedeia: "бодрый", Achernar: "тихий", Alnilam: "твёрдый", Schedar: "ровный", Gacrux: "зрелый",
  Pulcherrima: "напористый", Achird: "дружелюбный", Zubenelgenubi: "непринуждённый",
  Vindemiatrix: "бережный", Sadachbia: "энергичный", Sadaltager: "знающий", Sulafat: "тёплый",
};
export const voiceLabel = (v: string) => (VOICE_STYLE[v] ? `${v} — ${VOICE_STYLE[v]}` : v);
