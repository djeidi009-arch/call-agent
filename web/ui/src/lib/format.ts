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

const TINTS = [
  ["#E8F1FD", "#1F4E8C"],
  ["#FDF0E6", "#8A4513"],
  ["#F1ECFC", "#4D3591"],
  ["#E9F6F4", "#14605A"],
  ["#FCEBF1", "#8C2A4F"],
  ["#F3F1E6", "#5E5418"],
];
export function tintFor(key: string) {
  let h = 0;
  for (const c of key) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return TINTS[h % TINTS.length];
}
