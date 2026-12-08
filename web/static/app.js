// Call Agent web UI (vanilla JS, no build step).
const $ = (s, el = document) => el.querySelector(s);
const STATUS = { starting: "ЗАПУСК", dialing: "НАБОР", live: "LIVE", ended: "ЗАВЕРШЁН", failed: "ОШИБКА" };
const ACTIVE = ["starting", "dialing", "live"];
const LANG = { vi: "вьетнамский", en: "английский" };

let meta = null;
let current = null;       // full call object being viewed
let callSocket = null;
let room = null;          // LiveKit room when listening
const pendingLatency = {}; // role -> seconds of pause before its current reply

// ---------- helpers ----------
async function api(path, opts = {}) {
  const r = await fetch(path, { headers: { "Content-Type": "application/json" }, ...opts });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.detail || `Ошибка ${r.status}`);
  return data;
}
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
const fmtTime = (ts) => new Date(ts * 1000).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
function badge(status) {
  const b = el("span", `badge ${status}`, STATUS[status] || status);
  return b;
}
function speakerName(speaker) {
  const p = current?.params || {};
  return speaker === "caller" ? `${p.caller_name || "Я"} (агент)` : (p.company || "Компания");
}
// Minimal, safe markdown: headings, bold, lists, paragraphs.
function renderMarkdown(md, target) {
  target.replaceChildren();
  let list = null;
  for (const raw of md.split("\n")) {
    const line = raw.trim();
    if (!line) { list = null; continue; }
    const m = line.match(/^(\d+\.|[-*])\s+(.*)$/);
    const h = line.match(/^#{1,4}\s+(.*)$/);
    let node;
    if (m) {
      if (!list) { list = el(m[1].endsWith(".") ? "ol" : "ul"); target.append(list); }
      node = el("li"); list.append(node); inline(m[2], node);
    } else {
      list = null;
      node = el(h ? "h3" : "p"); target.append(node); inline(h ? h[1] : line, node);
    }
  }
  function inline(text, node) {
    text.split(/(\*\*[^*]+\*\*)/).forEach((part) => {
      if (part.startsWith("**") && part.endsWith("**")) node.append(el("strong", null, part.slice(2, -2)));
      else node.append(document.createTextNode(part));
    });
  }
}

// ---------- theme ----------
const savedTheme = localStorage.getItem("theme");
if (savedTheme) document.documentElement.dataset.theme = savedTheme;
$("#theme").onclick = () => {
  const t = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = t;
  localStorage.setItem("theme", t);
};

// ---------- history ----------
async function loadHistory() {
  const calls = await api("/api/calls");
  const ul = $("#history");
  ul.replaceChildren();
  if (!calls.length) ul.append(el("li", "h-sub", "Пока звонков нет"));
  for (const c of calls) {
    const li = el("li");
    if (current?.id === c.id) li.classList.add("active");
    li.append(el("div", "h-title", c.title));
    li.append(el("div", "h-sub", `${c.mode === "dialog" ? "AI Dialog" : "Звонок"} · ${LANG[c.language] || c.language} · ${fmtTime(c.created_at)}`));
    if (ACTIVE.includes(c.status) || c.status === "failed") li.append(badge(c.status));
    li.onclick = () => openCall(c.id);
    ul.append(li);
  }
}
function connectListSocket() {
  const ws = new WebSocket(`${location.origin.replace("http", "ws")}/ws`);
  ws.onmessage = () => loadHistory();
  ws.onclose = () => setTimeout(connectListSocket, 2000);
  setInterval(() => ws.readyState === 1 && ws.send("ping"), 25000);
}

// ---------- new call ----------
function showNew() {
  current = null;
  closeCallSocket();
  stopListening();
  $("#view-call").hidden = true;
  $("#view-new").hidden = false;
  history.replaceState(null, "", "/");
  syncMode();
  loadHistory();
}
function syncMode() {
  const mode = $("#call-form").mode.value;
  document.body.classList.toggle("mode-phone", mode === "phone");
}
$("#new-call").onclick = showNew;
$("#call-form").addEventListener("change", syncMode);
$("#call-form").onsubmit = async (e) => {
  e.preventDefault();
  const body = Object.fromEntries(new FormData(e.target));
  $("#form-error").textContent = "";
  $("#start-btn").disabled = true;
  try {
    const call = await api("/api/calls", { method: "POST", body: JSON.stringify(body) });
    await openCall(call.id);
  } catch (err) {
    $("#form-error").textContent = err.message;
  } finally {
    $("#start-btn").disabled = false;
  }
};

// ---------- call view ----------
async function openCall(id) {
  current = await api(`/api/calls/${id}`);
  history.replaceState(null, "", `/?call=${id}`);
  $("#view-new").hidden = true;
  $("#view-call").hidden = false;
  document.body.classList.toggle("mode-phone", current.mode === "phone");
  $("#call-title").textContent = current.title;
  const p = current.params;
  $("#call-meta").textContent = `${current.mode === "dialog" ? "AI Dialog" : p.phone_number} · ${LANG[current.language]} · ${fmtTime(current.created_at)}`;
  $("#goal-card").textContent = `Цель: ${p.goal}${p.context ? `\nФакты: ${p.context}` : ""}`;
  $("#transcript").replaceChildren();
  const items = [
    ...current.lines.map((l) => ({ ts: l.ts, kind: "line", v: l })),
    ...current.hints.map((h) => ({ ts: h.ts, kind: "hint", v: h })),
  ].sort((a, b) => a.ts - b.ts);
  items.forEach((i) => (i.kind === "line" ? addLine(i.v) : addHintLine(i.v)));
  $("#hints").replaceChildren();
  current.hints.forEach(addHintItem);
  renderStatus();
  renderSummary(current.summary);
  closeCallSocket();
  openCallSocket(id);
  loadHistory();
}
function renderStatus() {
  const s = current.status;
  $("#call-status").replaceWith(Object.assign(badge(s), { id: "call-status" }));
  const active = ACTIVE.includes(s);
  $("#stop").hidden = !active;
  $("#listen").hidden = !active;
  $(".control").classList.toggle("disabled", !active);
  if (!active) { $("#typing").hidden = true; stopListening(); }
  $("#call-error").hidden = !current.error;
  $("#call-error").textContent = current.error ? `Звонок прервался: ${current.error}` : "";
  if (!active) document.querySelectorAll(".msg .ru.pending").forEach((e) => { e.textContent = "(без перевода)"; });
}
function renderSummary(text) {
  const box = $("#summary");
  const ended = !ACTIVE.includes(current.status);
  box.hidden = !ended;
  if (!ended) return;
  if (text) return renderMarkdown(text, $("#summary-text"));
  const fresh = current.ended_at && Date.now() / 1000 - current.ended_at < 20;
  $("#summary-text").textContent = !meta?.gemini_key ? "Саммари недоступно без GOOGLE_API_KEY."
    : !document.querySelector(".msg") ? "Разговора не было — саммари нечего составлять."
    : fresh ? "Готовлю саммари…" : "Саммари нет. Нажмите «Обновить».";
}
function scrollDown() {
  const w = $(".transcript-wrap");
  w.scrollTop = w.scrollHeight;
}
function addLine(l) {
  const box = el("div", `msg ${l.speaker}`);
  box.dataset.id = l.id;
  const who = el("div", "who", speakerName(l.speaker));
  if (pendingLatency[l.speaker] != null) {
    const sec = pendingLatency[l.speaker];
    who.append(el("span", `lat${sec > 2 ? " slow" : ""}`, ` · пауза ${sec.toFixed(1).replace(".", ",")} с`));
    delete pendingLatency[l.speaker];
  }
  box.append(who);
  box.append(el("div", `ru${l.translation ? "" : " pending"}`, l.translation || "перевожу…"));
  box.append(el("div", "orig", l.text));
  $("#transcript").append(box);
  scrollDown();
}
function addHintLine(h) {
  const who = h.target === "callee" ? "компании" : "агенту";
  $("#transcript").append(el("div", "hint-line", `${h.kind === "action" ? "⚡" : "💬"} ${who}: ${h.text}`));
  scrollDown();
}
function addHintItem(h) {
  const li = el("li", null, h.text);
  li.append(el("small", null, `${h.kind === "action" ? "кнопка" : "подсказка"} · ${new Date(h.ts * 1000).toLocaleTimeString("ru-RU")}`));
  $("#hints").prepend(li);
}

function openCallSocket(id) {
  const ws = new WebSocket(`${location.origin.replace("http", "ws")}/ws?call=${id}`);
  callSocket = ws;
  const ping = setInterval(() => ws.readyState === 1 && ws.send("ping"), 25000);
  ws.onclose = () => { clearInterval(ping); if (callSocket === ws && current?.id === id) setTimeout(() => openCall(id), 2000); };
  ws.onmessage = (m) => {
    const ev = JSON.parse(m.data);
    if (current?.id !== id) return;
    switch (ev.type) {
      case "line": addLine(ev.line); $("#typing").hidden = true; break;
      case "translation": {
        const ru = $(`.msg[data-id="${ev.id}"] .ru`);
        if (ru) { ru.textContent = ev.translation; ru.classList.remove("pending"); }
        break;
      }
      case "hint": addHintLine(ev.hint); addHintItem(ev.hint); break;
      case "latency": pendingLatency[ev.role] = ev.seconds; break;
      case "agent_state": {
        const t = $("#typing");
        if (ev.state === "speaking") { t.hidden = false; t.textContent = `${speakerName(ev.role)} говорит…`; }
        else if (ev.state === "thinking") { t.hidden = false; t.textContent = `${speakerName(ev.role)} думает…`; }
        else t.hidden = true;
        break;
      }
      case "call": Object.assign(current, ev.call); renderStatus(); renderSummary(current.summary); break;
      case "summary": current.summary = ev.summary; renderSummary(ev.summary); break;
    }
  };
}
function closeCallSocket() {
  const ws = callSocket;
  callSocket = null;
  if (ws) ws.close();
}

// ---------- controls ----------
$("#hint-form").onsubmit = async (e) => {
  e.preventDefault();
  const text = $("#hint-text").value.trim();
  if (!text || !current) return;
  try {
    await api(`/api/calls/${current.id}/hint`, {
      method: "POST",
      body: JSON.stringify({ text, now: $("#hint-now").checked, target: current.mode === "dialog" ? $("#hint-target").value : "caller" }),
    });
    $("#hint-text").value = "";
  } catch (err) { alert(err.message); }
};
$("#hint-text").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) $("#hint-form").requestSubmit();
});
$("#stop").onclick = async () => { if (current) await api(`/api/calls/${current.id}/stop`, { method: "POST" }); };
$("#resummarize").onclick = async () => {
  $("#summary-text").textContent = "Готовлю саммари…";
  const r = await api(`/api/calls/${current.id}/summary`, { method: "POST" });
  if (r.summary) renderMarkdown(r.summary, $("#summary-text"));
};
function renderQuick() {
  const box = $("#quick");
  box.replaceChildren();
  for (const [key, label] of Object.entries(meta.quick_actions)) {
    const b = el("button", `btn${key === "hangup" ? " danger" : ""}`, label);
    b.type = "button";
    b.onclick = async () => {
      try { await api(`/api/calls/${current.id}/action`, { method: "POST", body: JSON.stringify({ action: key }) }); }
      catch (err) { alert(err.message); }
    };
    box.append(b);
  }
}

// ---------- listen (LiveKit, listen-only) ----------
async function startListening() {
  const LK = await import("https://cdn.jsdelivr.net/npm/livekit-client@2/dist/livekit-client.esm.mjs");
  const { url, token } = await api(`/api/calls/${current.id}/token`);
  room = new LK.Room();
  room.on(LK.RoomEvent.TrackSubscribed, (track) => {
    if (track.kind === "audio") document.body.append(Object.assign(track.attach(), { hidden: true }));
  });
  await room.connect(url, token);
  await room.startAudio();
  $("#listen").textContent = "🔇 Не слушать";
}
function stopListening() {
  if (!room) return;
  room.disconnect();
  room = null;
  document.querySelectorAll("body > audio").forEach((a) => a.remove());
  $("#listen").textContent = "🔈 Слушать";
}
$("#listen").onclick = async () => {
  if (room) return stopListening();
  try { await startListening(); } catch (err) { alert(`Не удалось подключить звук: ${err.message}`); room = null; }
};

// ---------- boot ----------
(async function boot() {
  meta = await api("/api/meta");
  for (const sel of document.querySelectorAll("select.voices")) {
    for (const v of meta.voices) sel.append(el("option", null, v));
  }
  $("#call-form").caller_voice.value = "Puck";
  $("#call-form").callee_voice.value = "Kore";
  $("#warn-key").hidden = meta.gemini_key;
  const phoneRadio = $('input[name="mode"][value="phone"]');
  phoneRadio.disabled = !meta.telephony;
  $("#phone-note").textContent = meta.telephony ? "через SIP-транк" : "телефония не настроена";
  renderQuick();
  connectListSocket();
  const id = new URLSearchParams(location.search).get("call");
  if (id) openCall(id).catch(showNew); else showNew();
})();
