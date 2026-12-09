/* Prototype mode: the same React app, but fetch() and WebSocket talk to an in-memory fake backend,
   so the build runs as a static page (no FastAPI, LiveKit or Gemini). */
import type { Call, Line, Meta, Status } from "@/lib/api";

const now = () => Date.now() / 1000;
const min = 60;

const META: Meta = {
  voices: ["Aoede", "Charon", "Puck", "Kore", "Fenrir"],
  quick_actions: {
    yes: "Да, подходит",
    no: "Нет, не подходит",
    wait: "Подождите секунду",
    repeat: "Повторите, пожалуйста",
    thanks: "Спасибо, до свидания",
  },
  gemini_key: true,
  telephony: true,
  livekit_url: "",
};

const line = (id: number, speaker: Line["speaker"], text: string, translation: string | null, ts: number): Line => ({ id, speaker, text, translation, ts });

function seed(): Call[] {
  const t = now();
  return [
    {
      id: "c1", mode: "phone", language: "vi", title: "Звоним в ресторан Хонсен забронировать столик", status: "ended",
      created_at: t - 26 * min, ended_at: t - 22 * min, error: null,
      params: { goal: "Забронировать столик на двоих на пятницу, 19:30.", company: "Ресторан Хонсен", phone_number: "+84 28 3822 1234", caller_name: "Никита" },
      lines: [
        line(1, "caller", "Xin chào, tôi muốn đặt bàn cho hai người vào tối thứ Sáu.", "Здравствуйте, хочу забронировать столик на двоих на вечер пятницы.", t - 26 * min),
        line(2, "callee", "Vâng, thứ Sáu mấy giờ ạ?", "Да, во сколько в пятницу?", t - 26 * min + 6),
        line(3, "caller", "Bảy rưỡi tối, được không ạ?", "В половине восьмого, можно?", t - 26 * min + 12),
        line(4, "callee", "Được ạ. Anh cho em xin tên và số điện thoại.", "Можно. Назовите имя и номер телефона.", t - 26 * min + 18),
        line(5, "caller", "Tên Nikita, số điện thoại 0 9 0 1 2 3 4 5 6 7.", "Имя Никита, телефон 090 123 4567.", t - 26 * min + 25),
        line(6, "callee", "Em đã ghi nhận. Hẹn gặp anh thứ Sáu.", "Записала. Ждём вас в пятницу.", t - 26 * min + 33),
      ],
      hints: [],
      summary: "- Столик на двоих, пятница 19:30\n- Бронь на имя Никита, телефон оставлен\n- Депозит не нужен\n- Ресторан подтвердил, ждёт в пятницу",
    },
    {
      id: "c2", mode: "phone", language: "en", title: "Звоним в спа Aqua записаться на массаж", status: "ended",
      created_at: t - 3 * 3600, ended_at: t - 3 * 3600 + 4 * min, error: null,
      params: { goal: "Записаться на массаж на субботу утром.", company: "Aqua Spa", phone_number: "+84 28 3910 0011" },
      lines: [
        line(1, "caller", "Hello, I'd like to book a massage for Saturday morning.", "Здравствуйте, хочу записаться на массаж в субботу утром.", t - 3 * 3600),
        line(2, "callee", "Sure, we have 10:00 or 11:30. Which do you prefer?", "Конечно, есть 10:00 или 11:30. Что удобнее?", t - 3 * 3600 + 8),
      ],
      hints: [],
      summary: "- Свободно 10:00 и 11:30\n- Нужно выбрать время и перезвонить",
    },
    {
      id: "c3", mode: "dialog", language: "vi", title: "Тест: аренда байка на неделю", status: "ended",
      created_at: t - 26 * 3600, ended_at: t - 26 * 3600 + 3 * min, error: null,
      params: { goal: "Узнать цену аренды байка на неделю.", company: "Bike Rent Saigon" },
      lines: [
        line(1, "caller", "Xin chào, cho tôi hỏi giá thuê xe máy một tuần.", "Здравствуйте, сколько стоит аренда байка на неделю?", t - 26 * 3600),
        line(2, "callee", "Một tuần là 700 nghìn đồng ạ.", "Неделя — 700 тысяч донгов.", t - 26 * 3600 + 7),
      ],
      hints: [], summary: "- Неделя аренды: 700 000 VND",
    },
    {
      id: "c4", mode: "phone", language: "vi", title: "Звоним в клинику Вимек записаться к терапевту", status: "failed",
      created_at: t - 2 * 86400, ended_at: t - 2 * 86400 + 60, error: "Нет ответа: абонент не взял трубку за 60 секунд.",
      params: { goal: "Записаться к терапевту.", company: "Клиника Вимек", phone_number: "+84 28 3000 0000" },
      lines: [], hints: [], summary: null,
    },
  ].map((c) => c as Call);
}

/* scripted live call used by «Позвонить» */
const SCRIPT: Array<[number, "caller" | "callee", string, string]> = [
  [1500, "caller", "Xin chào, tôi gọi từ nhà hàng Hồng Sen để đặt bàn.", "Здравствуйте, звоню в ресторан по поводу брони."],
  [3800, "callee", "Vâng, anh cần đặt cho bao nhiêu người ạ?", "Да, на сколько человек?"],
  [3500, "caller", "Cho hai người, tối thứ Sáu lúc bảy rưỡi.", "На двоих, вечер пятницы, 19:30."],
  [4200, "callee", "Xin lỗi, bảy rưỡi đã hết chỗ. Tám giờ được không ạ?", "Простите, на 19:30 мест нет. Подойдёт 20:00?"],
];

type Listener = (ev: Record<string, unknown>) => void;
const calls = new Map<string, Call>();
const uploads = new Map<string, { id: string; name: string; size: number }>();
const subs = new Set<{ call: string | null; fn: Listener }>();
let nextId = 10;

function emit(callId: string, ev: Record<string, unknown>) {
  subs.forEach((s) => { if (s.call === callId || s.call === null) s.fn(ev); });
}
function setStatus(c: Call, status: Status) {
  c.status = status;
  if (status === "ended" || status === "failed") c.ended_at = now();
  emit(c.id, { type: "call", call: { status: c.status, ended_at: c.ended_at } });
}
function pushLine(c: Call, speaker: Line["speaker"], text: string, translation: string) {
  const l = line(c.lines.length + 1, speaker, text, null, now());
  c.lines.push(l);
  emit(c.id, { type: "line", line: l });
  if (speaker === "callee") {
    c.summary = ["- Ресторан на связи, уточняет количество гостей", "- Время 19:30 занято, предлагают 20:00"].slice(0, c.lines.filter((x) => x.speaker === "callee").length).join("\n");
    emit(c.id, { type: "summary", summary: c.summary });
  }
  setTimeout(() => { l.translation = translation; emit(c.id, { type: "translation", id: l.id, translation }); }, 700);
}

function runScript(c: Call) {
  let delay = 0;
  const timers: number[] = [];
  timers.push(window.setTimeout(() => setStatus(c, "dialing"), 300));
  timers.push(window.setTimeout(() => setStatus(c, "live"), 7000));
  SCRIPT.forEach(([d, who, text, tr]) => {
    delay += d;
    timers.push(window.setTimeout(() => c.status === "live" && pushLine(c, who, text, tr), delay + 7000));
  });
  (c as Call & { _timers?: number[] })._timers = timers;
}

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}
const summarize = (c: Call) => ({ id: c.id, mode: c.mode, language: c.language, title: c.title, status: c.status, created_at: c.created_at, ended_at: c.ended_at });

function titleFor(p: Record<string, string>) {
  const goal = (p.goal || "").trim().replace(/\.$/, "");
  return p.company ? `Звонок: ${p.company}${goal ? `, ${goal.charAt(0).toLowerCase() + goal.slice(1, 50)}` : ""}` : "Новый звонок";
}

async function handle(url: string, method: string, body: Record<string, unknown> | null): Promise<Response> {
  const path = url.replace(/^https?:\/\/[^/]+/, "").split("?")[0];
  let m: RegExpMatchArray | null;
  if (path === "/api/meta") return json(META);
  if (path === "/api/uploads" && method === "POST") {
    const f = (body as { file: { name: string; size: number } }).file;
    const doc = { id: `d${nextId++}`, name: f.name, size: f.size };
    uploads.set(doc.id, doc);
    return json(doc);
  }
  if (path === "/api/calls" && method === "GET") return json([...calls.values()].map(summarize).sort((a, b) => b.created_at - a.created_at));
  if (path === "/api/calls" && method === "POST") {
    const p = (body ?? {}) as Record<string, string>;
    const id = `c${nextId++}`;
    const c: Call = {
      id, mode: (p.mode as Call["mode"]) ?? "phone", language: (p.language as Call["language"]) ?? "vi",
      title: p.title || titleFor(p), status: "starting", created_at: now(), ended_at: null, error: null,
      params: { goal: p.goal, company: p.company, phone_number: p.phone_number, context: p.context }, lines: [], hints: [], summary: null,
    };
    const files = ((body as { doc_ids?: string[] } | null)?.doc_ids ?? []).map((i) => uploads.get(i)).filter(Boolean) as { name: string; size: number }[];
    if (files?.length) c.hints.push({ text: "Документы для звонка", kind: "hint", target: "caller", ts: now(), files });
    calls.set(id, c);
    runScript(c);
    emit("*", { type: "call" });
    return json(c);
  }
  if ((m = path.match(/^\/api\/calls\/([^/]+)$/))) {
    const c = calls.get(m[1]);
    if (!c) return json({ detail: "Звонок не найден" }, 404);
    if (method === "DELETE") { calls.delete(c.id); emit("*", { type: "call" }); return json({ ok: true }); }
    return json(c);
  }
  if ((m = path.match(/^\/api\/calls\/([^/]+)\/(\w+)$/))) {
    const c = calls.get(m[1]);
    if (!c) return json({ detail: "Звонок не найден" }, 404);
    if (m[2] === "stop") {
      ((c as Call & { _timers?: number[] })._timers ?? []).forEach(clearTimeout);
      setStatus(c, "ended"); emit("*", { type: "call" });
      return json({ ok: true });
    }
    if (m[2] === "summary") {
      c.summary = "- Ресторан подтвердил столик на двоих\n- Время: пятница, 20:00 вместо 19:30\n- Депозит не нужен";
      emit(c.id, { type: "summary", summary: c.summary });
      return json({ ok: true });
    }
    if (m[2] === "hint" || m[2] === "action") {
      const text = m[2] === "hint" ? String(body?.text ?? "") : META.quick_actions[String(body?.action)] ?? "";
      const ids = Array.isArray(body?.doc_ids) ? (body.doc_ids as string[]) : [];
      const files = ids.map((i) => uploads.get(i)).filter(Boolean) as { name: string; size: number }[];
      if (!text && !files.length) return json({ detail: "Нужен текст или файл" }, 422);
      const h = { text: text || "Документы для звонка", kind: m[2] as "hint" | "action", target: "caller" as const, ts: now(), files: files.length ? files : undefined };
      c.hints.push(h); emit(c.id, { type: "hint", hint: h });
      setTimeout(() => c.status === "live" && pushLine(c, "caller", "Vâng, tám giờ cũng được ạ. Cảm ơn chị.", "Да, 20:00 тоже подойдёт. Спасибо."), 1400);
      return json({ ok: true });
    }
    if (m[2] === "token") return json({ detail: "В прототипе звука нет" }, 503);
  }
  return json({ detail: "Не найдено" }, 404);
}

class MockWebSocket {
  static OPEN = 1;
  readyState = 1;
  onopen: (() => void) | null = null;
  onmessage: ((m: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  private sub: { call: string | null; fn: Listener };
  constructor(url: string) {
    const q = new URL(url, location.href).searchParams.get("call");
    this.sub = { call: q, fn: (ev) => this.onmessage?.({ data: JSON.stringify(ev) }) };
    subs.add(this.sub);
    setTimeout(() => this.onopen?.(), 0);
  }
  send() {}
  close() { subs.delete(this.sub); this.readyState = 3; }
}

export function installMockBackend() {
  seed().forEach((c) => calls.set(c.id, c));
  const realFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!url.includes("/api/")) return realFetch(input, init);
    const raw = init?.body;
    const body = raw instanceof FormData ? { file: (() => { const f = raw.get("file") as File; return { name: f.name, size: f.size }; })() } : raw ? JSON.parse(String(raw)) : null;
    return new Promise((res) => setTimeout(() => handle(url, (init?.method ?? "GET").toUpperCase(), body).then(res), 120));
  };
  (window as unknown as { WebSocket: unknown }).WebSocket = MockWebSocket;
  // sandboxed iframes forbid pushState on some origins; routing state lives in React anyway
  const ps = history.pushState.bind(history);
  history.pushState = (...a) => { try { ps(...a); } catch { /* ignore */ } };
}
