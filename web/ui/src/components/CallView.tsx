import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { MorphIcon } from "morphicons/react";
import { Volume2, VolumeX, PanelRight, PanelRightClose } from "lucide";
import { AlertTriangle, ArrowLeft, PhoneOff, ArrowUp, Lightbulb, RefreshCw, RotateCcw, Sparkles, Trash2, Zap } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { api, isActive, LANG, post, type Call, type Hint, type Line, type Meta, type Speaker } from "@/lib/api";
import { fmtClock } from "@/lib/format";
import { useCallStream, useElapsed, type AgentState } from "@/lib/hooks";
import { cn } from "@/lib/utils";
import { AgentAvatar, Avatar } from "./Avatar";
import { BlurText } from "./bits/BlurText";
import { ShinyText } from "./bits/ShinyText";
import { renderMarkdown } from "./markdown";
import { StatusPill } from "./StatusPill";
import { Button } from "./ui/button";
import { Switch } from "./ui/switch";
import { Tip } from "./ui/tooltip";

export function CallView({ id, meta, onBack, onRepeat, onDeleted }: {
  id: string;
  meta: Meta | null;
  onBack: () => void;
  onRepeat: (c: Call) => void;
  onDeleted: () => void;
}) {
  const { call, error, agent, fresh, lat } = useCallStream(id);
  const [infoOpen, setInfoOpen] = useState(true);
  const active = call ? isActive(call.status) : false;
  const seconds = useElapsed(call?.created_at, call?.ended_at, active);

  if (error) return <Empty title="Звонок не найден" text={/не найден|not found|404/i.test(error) ? "Возможно, его удалили." : error} action={<Button variant="outline" onClick={onBack}>К списку</Button>} />;
  if (!call) return <div className="flex flex-1 items-center justify-center"><ShinyText text="Загружаю звонок…" /></div>;

  const p = call.params;
  const company = p.company || call.title;
  const sub = [call.mode === "dialog" ? "Тестовый диалог" : p.phone_number, LANG[call.language]].filter(Boolean).join(" · ");

  return (
    <div className="flex min-h-0 min-w-0 flex-1">
      <section aria-label="Разговор" className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b border-line px-4 py-3 sm:px-6">
          <Button variant="ghost" size="icon-sm" className="md:hidden" onClick={onBack} aria-label="К списку звонков"><ArrowLeft className="size-4" /></Button>
          <Avatar name={company} size={40} />
          <div className="grid min-w-0 flex-1 gap-1">
            <h1 className="truncate text-[17px] font-bold tracking-[-0.01em]">{call.title}</h1>
            <span className="flex min-w-0 items-center gap-2 text-[13px] text-muted">
              <StatusPill status={call.status} seconds={seconds} className="h-6 shrink-0 px-2.5 text-[12px]" />
              <span className="truncate xl:hidden">{sub}</span>
              <span className="hidden truncate xl:inline">{LANG[call.language]}</span>
            </span>
          </div>
          <div className="flex items-center gap-2">
            {active && <ListenButton callId={call.id} />}
            {active && (
              <Button variant="danger-soft" className="px-3 sm:px-4" aria-label="Завершить звонок" onClick={() => post(`/api/calls/${call.id}/stop`)}>
                <PhoneOff className="size-[18px] sm:hidden" strokeWidth={1.75} /><span className="hidden sm:inline">Завершить</span>
              </Button>
            )}
            {!active && (
              <Tip label="Удалить звонок">
                <Button variant="ghost" size="icon" aria-label="Удалить звонок" onClick={async () => {
                  if (!confirm("Удалить этот звонок из истории?")) return;
                  await api(`/api/calls/${call.id}`, { method: "DELETE" });
                  onDeleted();
                }}><Trash2 className="size-[18px]" strokeWidth={1.75} /></Button>
              </Tip>
            )}
            <Tip label={infoOpen ? "Скрыть детали" : "Детали звонка"}>
              <Button variant="ghost" size="icon" className="hidden xl:inline-flex" aria-label={infoOpen ? "Скрыть детали" : "Детали звонка"} aria-pressed={infoOpen} onClick={() => setInfoOpen((v) => !v)}>
                <MorphIcon icon={infoOpen ? PanelRightClose : PanelRight} size={18} strokeWidth={1.75} />
              </Button>
            </Tip>
          </div>
        </header>

        <Transcript call={call} agent={agent} fresh={fresh} lat={lat} meta={meta} />

        {active ? <Composer call={call} meta={meta} /> : <EndedBar call={call} seconds={seconds} onRepeat={() => onRepeat(call)} />}
      </section>

      {infoOpen && <InfoPanel call={call} />}
    </div>
  );
}

/* ---------------- listen ---------------- */

function ListenButton({ callId }: { callId: string }) {
  const room = useRef<{ disconnect: () => void } | null>(null);
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const stop = () => {
    room.current?.disconnect();
    room.current = null;
    document.querySelectorAll("audio[data-listen]").forEach((a) => a.remove());
    setOn(false);
  };
  useEffect(() => stop, [callId]);
  const start = async () => {
    setBusy(true);
    try {
      const LK = await import("livekit-client");
      const { url, token } = await api<{ url: string; token: string }>(`/api/calls/${callId}/token`);
      const r = new LK.Room();
      r.on(LK.RoomEvent.TrackSubscribed, (track) => {
        if (track.kind === "audio") {
          const el = track.attach();
          el.dataset.listen = "1";
          el.hidden = true;
          document.body.append(el);
        }
      });
      await r.connect(url, token);
      await r.startAudio();
      room.current = r;
      setOn(true);
    } catch (e) {
      alert(`Не удалось подключить звук: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Tip label={on ? "Выключить звук" : "Слушать звонок"}>
    <Button variant={on ? "soft" : "outline"} className="px-3 2xl:px-4" disabled={busy} aria-label={on ? "Выключить звук" : "Слушать звонок"} onClick={() => (on ? stop() : start())} aria-pressed={on}>
      <MorphIcon icon={on ? VolumeX : Volume2} size={18} strokeWidth={1.75} />
      <span className="hidden 2xl:inline">{on ? "Выключить звук" : "Слушать"}</span>
    </Button>
    </Tip>
  );
}

/* ---------------- transcript ---------------- */

type Item = { kind: "line"; ts: number; v: Line } | { kind: "hint"; ts: number; v: Hint };

function Transcript({ call, agent, fresh, lat, meta }: {
  call: Call; agent: AgentState; fresh: Set<string>; lat: Record<string, number>; meta: Meta | null;
}) {
  const box = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const items: Item[] = [
    ...call.lines.map((v) => ({ kind: "line" as const, ts: v.ts, v })),
    ...call.hints.map((v) => ({ kind: "hint" as const, ts: v.ts, v })),
  ].sort((a, b) => a.ts - b.ts);
  const active = isActive(call.status);
  const names: Record<Speaker, string> = {
    caller: call.mode === "dialog" ? `Агент · ${call.params.caller_name || "вы"}` : `Агент от имени ${call.params.caller_name || "вас"}`,
    callee: call.params.company || "Компания",
  };

  useLayoutEffect(() => {
    const el = box.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  });

  const started = new Date(call.created_at * 1000).toLocaleString("ru-RU", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

  return (
    <div
      ref={box}
      onScroll={(e) => { const t = e.currentTarget; stick.current = t.scrollHeight - t.scrollTop - t.clientHeight < 80; }}
      className="min-h-0 flex-1 overflow-y-auto bg-canvas px-4 py-6 sm:px-8"
      aria-live="polite"
    >
      <div className="mx-auto grid max-w-[760px] gap-5">
        <GoalCard call={call} />
        <div className="flex items-center gap-3 text-[12px] font-semibold text-muted">
          <span className="h-px flex-1 bg-line" />Начало звонка, {started}<span className="h-px flex-1 bg-line" />
        </div>

        {items.length === 0 && active && (
          <p className="py-6 text-center text-[14px] text-muted">
            {call.status === "dialing" ? "Набираю номер. Как только возьмут трубку, здесь появится разговор." : "Подключаю агента…"}
          </p>
        )}

        {items.map((it) =>
          it.kind === "line" ? (
            <Bubble key={`l${it.v.id}`} lang={call.language} line={it.v} name={names[it.v.speaker]} fresh={fresh.has(String(it.v.id))} pause={lat[String(it.v.id)]} ended={!active} />
          ) : (
            <HintChip key={`h${it.v.id ?? it.ts}`} hint={it.v} />
          ),
        )}

        <AnimatePresence>
          {agent && active && (
            <motion.div
              key={`${agent.role}-${agent.state}`}
              initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
              className={cn("flex items-center gap-2.5", agent.role === "caller" && "flex-row-reverse")}
            >
              {agent.role === "caller" ? <AgentAvatar size={28} /> : <Avatar name={names.callee} size={28} />}
              <span className="inline-flex items-center gap-2 rounded-2xl bg-panel px-3.5 py-2.5 text-[13px] font-medium text-muted shadow-[0_1px_2px_rgb(16_24_40/0.05)]">
                <span className="flex gap-1" aria-hidden="true">
                  {[0, 0.15, 0.3].map((d) => <span key={d} className="size-1.5 rounded-full bg-faint" style={{ animation: `dots 1.2s ${d}s infinite` }} />)}
                </span>
                {agent.role === "caller" ? "Агент" : names.callee} {agent.state === "speaking" ? "говорит" : "думает"}
              </span>
            </motion.div>
          )}
        </AnimatePresence>

        {call.error && (
          <div role="alert" className="flex gap-3 rounded-2xl border border-danger/25 bg-danger-soft px-4 py-3 text-[14px] text-danger">
            <AlertTriangle className="mt-0.5 size-[18px] shrink-0" strokeWidth={1.75} />
            <span>Звонок прервался: {call.error}</span>
          </div>
        )}

        {!active && <Summary call={call} meta={meta} />}
      </div>
    </div>
  );
}

function GoalCard({ call }: { call: Call }) {
  return (
    <div className="rounded-2xl border border-line bg-panel px-4 py-3.5 xl:hidden">
      <p className="text-[13px] font-semibold text-muted">Цель звонка</p>
      <p className="mt-1 text-[14px] leading-relaxed">{call.params.goal}</p>
    </div>
  );
}

function Bubble({ line, lang, name, fresh, pause, ended }: { line: Line; lang: string; name: string; fresh: boolean; pause?: number; ended: boolean }) {
  const mine = line.speaker === "caller";
  const time = new Date(line.ts * 1000).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
      className={cn("flex items-end gap-2.5", mine && "flex-row-reverse")}
    >
      {mine ? <AgentAvatar size={32} /> : <Avatar name={name} size={32} />}
      <div className={cn("grid max-w-[min(560px,82%)] gap-1.5", mine && "justify-items-end")}>
        <span className="flex items-baseline gap-2 px-1 text-[12px] text-muted">
          <span className="font-semibold text-ink/80">{name}</span>
          <span className="tabular">{time}</span>
          {pause != null && (
            <Tip label="Сколько собеседник ждал ответа">
              <span className={cn("tabular", pause > 2 && "font-semibold text-warn")}>пауза {pause.toFixed(1).replace(".", ",")} с</span>
            </Tip>
          )}
        </span>
        <div
          className={cn(
            "rounded-[20px] px-4 py-3",
            mine ? "rounded-br-md bg-brand-soft text-ink" : "rounded-bl-md bg-panel shadow-[0_1px_2px_rgb(16_24_40/0.05)] ring-1 ring-line/70",
          )}
        >
          <p className="text-pretty text-[15px] leading-[1.5]">
            {line.translation ? (
              <BlurText text={line.translation} animate={fresh} />
            ) : ended ? (
              <span className={mine ? "text-brand-ink/70" : "text-muted"}>Без перевода</span>
            ) : (
              <ShinyText text="Перевожу…" base={mine ? "#bfe3cd" : "#686d77"} shine={mine ? "#ffffff" : "#c9ccd3"} />
            )}
          </p>
          <p lang={lang} className={cn("mt-1.5 text-[13px] leading-[1.45]", mine ? "text-brand-ink/70" : "text-muted")}>{line.text}</p>
        </div>
      </div>
    </motion.div>
  );
}

function HintChip({ hint }: { hint: Hint }) {
  const action = hint.kind === "action";
  const who = hint.target === "callee" ? "компании" : "агенту";
  return (
    <div className="flex justify-center">
      <span className="inline-flex max-w-[90%] items-center gap-2 rounded-full border border-dashed border-brand-line bg-brand-tint px-3.5 py-1.5 text-[13px] text-brand-ink">
        {action ? <Zap className="size-3.5 shrink-0" strokeWidth={2} /> : <Lightbulb className="size-3.5 shrink-0" strokeWidth={2} />}
        <span className="truncate"><span className="font-semibold">{action ? "Команда" : "Подсказка"} {who}:</span> {hint.text}</span>
      </span>
    </div>
  );
}

function Summary({ call, meta }: { call: Call; meta: Meta | null }) {
  const [busy, setBusy] = useState(false);
  const hadTalk = call.lines.length > 0;
  const fresh = call.ended_at != null && Date.now() / 1000 - call.ended_at < 20;
  const placeholder = !meta?.gemini_key
    ? "Итог недоступен: не задан GOOGLE_API_KEY."
    : !hadTalk
      ? "Разговора не было, подводить нечего."
      : fresh || busy
        ? null
        : "Итога пока нет. Нажмите «Обновить».";
  return (
    <section aria-label="Итог звонка" className="mt-2 rounded-[22px] border border-brand-line bg-brand-tint p-5">
      <div className="flex items-center gap-2.5">
        <span className="flex size-8 items-center justify-center rounded-full bg-brand text-white"><Sparkles className="size-4" strokeWidth={2} /></span>
        <h2 className="flex-1 text-[15px] font-bold text-brand-ink">Итог звонка</h2>
        {hadTalk && meta?.gemini_key && (
          <Button size="sm" variant="ghost" className="text-brand-ink hover:bg-brand-soft" disabled={busy} onClick={async () => {
            setBusy(true);
            try { await post(`/api/calls/${call.id}/summary`); } finally { setBusy(false); }
          }}>
            <RefreshCw className={cn("size-3.5", busy && "animate-spin")} /> Обновить
          </Button>
        )}
      </div>
      <div className="mt-3 text-[14px] leading-relaxed text-ink [&_h3]:mt-3 [&_h3]:font-bold [&_li]:mt-1 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:mt-2 [&_ul]:list-disc [&_ul]:pl-5">
        {call.summary ? renderMarkdown(call.summary) : placeholder ? <p className="text-muted">{placeholder}</p> : <ShinyText text="Подвожу итог разговора…" base="#0b4a2b" shine="#7cc29a" />}
      </div>
    </section>
  );
}

/* ---------------- composer ---------------- */

function Composer({ call, meta }: { call: Call; meta: Meta | null }) {
  const [text, setText] = useState("");
  const [now, setNow] = useState(true);
  const [target, setTarget] = useState<Speaker>("caller");
  const [sending, setSending] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const live = call.status === "live";

  const send = async () => {
    const t = text.trim();
    if (!t) return;
    setSending("hint"); setErr(null);
    try {
      await post(`/api/calls/${call.id}/hint`, { text: t, now, target: call.mode === "dialog" ? target : "caller" });
      setText("");
    } catch (e) { setErr((e as Error).message); } finally { setSending(null); }
  };
  const act = async (key: string) => {
    setSending(key); setErr(null);
    try { await post(`/api/calls/${call.id}/action`, { action: key }); } catch (e) { setErr((e as Error).message); } finally { setSending(null); }
  };

  return (
    <div className="border-t border-line bg-panel px-3 pb-3 pt-3 sm:px-6 sm:pb-4">
      <div className="mx-auto max-w-[760px]">
        <form
          onSubmit={(e) => { e.preventDefault(); send(); }}
          className="rounded-[20px] border border-brand-line bg-brand-tint p-2 transition-[border-color,box-shadow] duration-200 focus-within:border-brand focus-within:ring-4 focus-within:ring-brand/10"
        >
          <div className="flex items-center gap-2 px-2 pb-2 pt-1">
            <Sparkles className="size-4 shrink-0 text-brand" strokeWidth={2} aria-hidden="true" />
            <span className="text-[13px] font-bold text-brand-ink">Подсказка агенту</span>
            <span className="text-[12px] text-brand-ink/75">команда или свой текст</span>
          </div>
          <div className="flex items-center gap-2 overflow-x-auto px-1 pb-2 [mask-image:linear-gradient(to_right,black_88%,transparent)] [scrollbar-width:none]" role="group" aria-label="Быстрые команды агенту">
            {meta && Object.entries(meta.quick_actions).map(([key, label]) => (
              <button
                type="button"
                key={key}
                onClick={() => act(key)}
                disabled={sending !== null}
                className={cn(
                  "h-8 shrink-0 rounded-full border px-3 text-[13px] font-semibold transition-[background-color,border-color,transform] duration-200 active:scale-[0.97] disabled:opacity-60",
                  key === "hangup"
                    ? "border-danger/25 bg-panel text-danger hover:bg-danger-soft"
                    : "border-brand-line bg-panel text-brand-ink hover:border-brand/40 hover:bg-brand-soft",
                )}
              >
                {sending === key ? "Отправляю…" : label}
              </button>
            ))}
          </div>
          <div className="flex items-end gap-2 rounded-[14px] bg-panel p-1.5 pl-3.5 shadow-[0_1px_2px_rgb(16_24_40/0.06)]">
            <label className="flex-1">
              <span className="sr-only">Подсказка агенту</span>
              <textarea
                rows={1}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
                placeholder="Подсказка агенту по-русски…"
                className="max-h-32 min-h-9 w-full resize-none bg-transparent py-2 text-[14px] leading-snug placeholder:text-faint focus:outline-none"
              />
            </label>
            <Button type="submit" variant="ink" size="icon" className="size-9 rounded-full" disabled={!text.trim() || sending !== null} aria-label="Отправить подсказку">
              <ArrowUp className="size-[18px]" strokeWidth={2.25} />
            </Button>
          </div>
        </form>

        <div className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-2 px-1 text-[13px] text-muted">
          <label className="flex cursor-pointer items-center gap-2">
            <Switch checked={now} onCheckedChange={setNow} aria-label="Сказать в ближайшую паузу" />
            Сказать в ближайшую паузу
          </label>
          {call.mode === "dialog" && (
            <label className="flex items-center gap-2">
              Кому:
              <select value={target} onChange={(e) => setTarget(e.target.value as Speaker)} className="h-8 rounded-lg bg-canvas px-2 font-semibold text-ink">
                <option value="caller">агенту</option>
                <option value="callee">«компании» в тесте</option>
              </select>
            </label>
          )}
          {!live && <span>Команды сработают, когда начнётся разговор</span>}
          <span className="ml-auto hidden text-faint 2xl:inline">Shift+Enter — новая строка</span>
          {err && <span role="alert" className="w-full text-danger">{err}</span>}
        </div>
      </div>
    </div>
  );
}

function EndedBar({ call, seconds, onRepeat }: { call: Call; seconds: number; onRepeat: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-3 border-t border-line bg-panel px-6 py-3.5 text-[14px]">
      <span className="text-muted">
        {call.status === "failed" ? "Не удался" : "Завершён"} · <span className="tabular font-semibold text-ink">{fmtClock(seconds)}</span> · реплик: {call.lines.length}
      </span>
      <Button variant="outline" size="sm" className="ml-auto" onClick={onRepeat}><RotateCcw className="size-3.5" /> Позвонить ещё раз</Button>
    </div>
  );
}

/* ---------------- info panel ---------------- */

function InfoPanel({ call }: { call: Call }) {
  const p = call.params;
  const facts = (p.context || "").split(/\n+|(?<=[.;])\s+/).map((s) => s.trim()).filter(Boolean);
  const rows: [string, string][] = [
    ["Режим", call.mode === "dialog" ? "Тестовый диалог двух агентов" : "Реальный звонок"],
    ["Язык разговора", LANG[call.language] ?? call.language],
    ...(p.phone_number ? [["Номер", p.phone_number] as [string, string]] : []),
    ["Говорит от имени", p.caller_name || "—"],
    ["Голос агента", p.caller_voice || "—"],
    ...(call.mode === "dialog" ? [["Голос компании", p.callee_voice || "—"] as [string, string]] : []),
  ];
  return (
    <aside aria-label="Детали звонка" className="hidden w-[300px] shrink-0 overflow-y-auto border-l border-line xl:block">
      <div className="grid gap-6 p-5">
        <section className="grid gap-2">
          <h2 className="text-[13px] font-semibold text-muted">Цель</h2>
          <p className="text-[15px] font-semibold leading-snug">{p.goal}</p>
        </section>

        <section className="grid gap-2.5">
          <h2 className="text-[13px] font-semibold text-muted">Что агент может сообщить</h2>
          {facts.length ? (
            <ul className="grid gap-2">
              {facts.map((f, i) => (
                <li key={i} className="flex gap-2.5 rounded-xl bg-canvas px-3 py-2.5 text-[13px] leading-snug">
                  <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-brand" aria-hidden="true" />{f}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[13px] text-muted">Фактов не задано: агент ничего о вас не расскажет.</p>
          )}
          <p className="text-[12px] leading-relaxed text-muted">Агент называет их только если спросят.</p>
        </section>

        {call.mode === "dialog" && p.callee_persona && (
          <section className="grid gap-2">
            <h2 className="text-[13px] font-semibold text-muted">Как ведёт себя «компания»</h2>
            <p className="text-[13px] leading-relaxed">{p.callee_persona}</p>
          </section>
        )}

        <section className="grid gap-1">
          <h2 className="mb-1 text-[13px] font-semibold text-muted">Параметры</h2>
          {rows.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-3 border-b border-line/70 py-2 text-[13px] last:border-0">
              <span className="text-muted">{k}</span><span className="text-right font-semibold">{v}</span>
            </div>
          ))}
        </section>
      </div>
    </aside>
  );
}

export function Empty({ title, text, action }: { title: string; text: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
      <h2 className="text-[17px] font-bold">{title}</h2>
      <p className="max-w-sm text-[14px] leading-relaxed text-muted">{text}</p>
      {action}
    </div>
  );
}
