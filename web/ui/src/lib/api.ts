export type Status = "starting" | "dialing" | "live" | "ended" | "failed";
export type Mode = "dialog" | "phone";
export type Speaker = "caller" | "callee";

export interface Meta {
  voices: string[];
  quick_actions: Record<string, string>;
  gemini_key: boolean;
  telephony: boolean;
  livekit_url: string;
}
export interface CallParams {
  goal: string;
  context?: string;
  company?: string;
  caller_name?: string;
  caller_voice?: string;
  callee_voice?: string;
  callee_persona?: string;
  phone_number?: string;
}
export interface CallSummary {
  id: string;
  mode: Mode;
  language: "vi" | "en";
  title: string;
  status: Status;
  created_at: number;
  ended_at: number | null;
}
export interface Line {
  id: number | string;
  speaker: Speaker;
  text: string;
  translation: string | null;
  ts: number;
}
export interface Hint {
  id?: number | string;
  text: string;
  kind: "hint" | "action";
  target: Speaker;
  ts: number;
  /** Прототип: приложенные к подсказке файлы. */
  files?: { name: string; size: number }[];
}
export interface Call extends CallSummary {
  params: CallParams;
  lines: Line[];
  hints: Hint[];
  summary: string | null;
  error: string | null;
}

export const ACTIVE: Status[] = ["starting", "dialing", "live"];
export const isActive = (s: Status) => ACTIVE.includes(s);
export const LANG: Record<string, string> = { vi: "вьетнамский", en: "английский" };

export async function api<T = unknown>(path: string, opts: RequestInit = {}): Promise<T> {
  const r = await fetch(path, { headers: { "Content-Type": "application/json" }, ...opts });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((data as { detail?: string }).detail || `Ошибка ${r.status}`);
  return data as T;
}

export const post = <T = unknown>(path: string, body?: unknown) =>
  api<T>(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) });

/** Загружает документ, сервер достаёт из него текст; id потом идёт в новый звонок или в подсказку. */
export async function uploadFile(file: File): Promise<{ id: string; name: string; size: number }> {
  const form = new FormData();
  form.append("file", file);
  const r = await fetch("/api/uploads", { method: "POST", body: form });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${file.name}: ${(data as { detail?: string }).detail || `ошибка ${r.status}`}`);
  return data as { id: string; name: string; size: number };
}

export const wsUrl = (q = "") => `${location.origin.replace(/^http/, "ws")}/ws${q}`;
