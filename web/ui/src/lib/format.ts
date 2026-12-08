export const fmtClock = (sec: number) => {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};

export function fmtWhen(ts: number) {
  const d = new Date(ts * 1000);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  const y = new Date(now); y.setDate(now.getDate() - 1);
  const time = d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
  if (sameDay) return time;
  if (d.toDateString() === y.toDateString()) return `вчера`;
  return d.toLocaleDateString("ru-RU", { day: "numeric", month: "short" });
}

export function initials(name: string) {
  const w = name.replace(/[«»"]/g, "").trim().split(/\s+/).filter(Boolean);
  if (!w.length) return "?";
  return (w[0][0] + (w[1]?.[0] ?? "")).toUpperCase();
}

// Avatars stay inside the Dodger Blue palette: light blues and cool greys, never a rainbow.
const TINTS = [
  ["#D8F1FF", "#125DBB"],
  ["#EEF2F6", "#3E4757"],
  ["#EEF9FF", "#155093"],
  ["#E5EAF0", "#4B5563"],
];
export function tintFor(key: string) {
  let h = 0;
  for (const c of key) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return TINTS[h % TINTS.length];
}
