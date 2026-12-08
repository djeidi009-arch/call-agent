import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowUp, Bot, Lightbulb, Loader2, PanelRight, PhoneOff, RefreshCw, RotateCcw, Trash2, Volume2, VolumeX, Zap } from "lucide-react";
import { api, isActive, LANG, post, type Call, type Hint, type Line, type Meta, type Speaker } from "@/lib/api";
import { fmtClock } from "@/lib/format";
import { useCallStream, useElapsed, type AgentState } from "@/lib/hooks";
import { cn } from "@/lib/utils";
import { BackButton } from "./BackButton";
import { renderMarkdown } from "./markdown";
import { StatusBadge } from "./StatusBadge";
import { Alert } from "./ui/alert";
import { Avatar } from "./ui/avatar";
import { Button } from "./ui/button";
import { Card, CardInset } from "./ui/card";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "./ui/dialog";
import { EmptyState } from "./ui/empty-state";
import { IconButton } from "./ui/icon-button";
import { Select, SelectItem } from "./ui/select";
import { Skeleton, SkeletonGroup } from "./ui/skeleton";
import { Switch } from "./ui/switch";
import { Textarea } from "./ui/textarea";
import { Tooltip } from "./ui/tooltip";

export function CallView({ id, meta, onBack, onRepeat, onDeleted }: {
  id: string;
  meta: Meta | null;
  onBack: () => void;
  onRepeat: (c: Call) => void;
  onDeleted: () => void;
}) {
  const { call, error, agent, fresh, lat } = useCallStream(id);
  const [infoOpen, setInfoOpen] = useState(true);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const active = call ? isActive(call.status) : false;
  const seconds = useElapsed(call?.created_at, call?.ended_at, active);

  if (error) {
    return (
      <Card className="flex-1 justify-center">
        <EmptyState
          tone="error" title="Звонок не найден"
          description={/не найден|not found|404/i.test(error) ? "Возможно, его удалили." : error}
          action={<Button variant="secondary" onClick={onBack}>К списку</Button>}
        />
      </Card>
    );
  }
  if (!call) {
    return (
      <SkeletonGroup label="Загружаю звонок" className="flex flex-1 flex-col gap-150">
        <div className="flex flex-col gap-100 pt-100 pb-050"><Skeleton className="h-400 w-1/3" /><Skeleton className="w-1/4" /></div>
        <Skeleton shape="block" className="flex-1 rounded-400" />
      </SkeletonGroup>
    );
  }

  const p = call.params;
  const meta2 = [call.mode === "dialog" ? "Тестовый диалог" : p.phone_number, LANG[call.language], fmtClock(seconds)].filter(Boolean).join(" · ");

  return (
    <>
      <div className="flex min-h-0 flex-1 gap-150">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-150">
          <Card className="min-h-0 flex-1 gap-0 p-0 bp-200:p-0">
            <header className="flex shrink-0 flex-col gap-100 border-b border-divider px-200 py-150 bp-200:px-300">
              <h1 className="truncate text-title-l text-text">{call.title}</h1>
              <div className="flex flex-wrap items-center justify-between gap-100">
                <p className="flex min-w-0 items-center gap-100 text-body-s text-text-muted">
                  <StatusBadge status={call.status} /><span className="truncate tabular-nums">{meta2}</span>
                </p>
                <div className="flex shrink-0 items-center gap-100">
            <BackButton onClick={onBack} />
            {active && <ListenButton callId={call.id} />}
            {active && <Button variant="secondary" iconStart={<PhoneOff />} onClick={() => post(`/api/calls/${call.id}/stop`)}>Завершить</Button>}
            {!active && <Button variant="secondary" iconStart={<RotateCcw />} onClick={() => onRepeat(call)}>Позвонить ещё раз</Button>}
            {!active && <IconButton label="Удалить звонок" icon={<Trash2 />} onClick={() => setConfirmDelete(true)} />}
            <IconButton
              label={infoOpen ? "Скрыть детали" : "Детали звонка"} icon={<PanelRight />}
              aria-pressed={infoOpen} onClick={() => setInfoOpen((v) => !v)} className="hidden bp-400:inline-flex"
            />
          </div>
              </div>
            </header>
            <Transcript call={call} agent={agent} fresh={fresh} lat={lat} meta={meta} infoOpen={infoOpen} />
          </Card>
          {active && <Composer call={call} meta={meta} />}
        </div>
        {infoOpen && <InfoPanel call={call} />}
      </div>

      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Удалить звонок?</DialogTitle>
            <DialogDescription>Разговор, перевод и итог пропадут из истории. Вернуть их не получится.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild><Button variant="secondary">Отмена</Button></DialogClose>
            <Button onClick={async () => { await api(`/api/calls/${call.id}`, { method: "DELETE" }); setConfirmDelete(false); onDeleted(); }}>Удалить</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/* ---------------- listen ---------------- */

function ListenButton({ callId }: { callId: string }) {
  const room = useRef<{ disconnect: () => void } | null>(null);
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const stop = () => {
    room.current?.disconnect();
    room.current = null;
    document.querySelectorAll("audio[data-listen]").forEach((a) => a.remove());
    setOn(false);
  };
  useEffect(() => stop, [callId]);
  const start = async () => {
    setBusy(true); setErr(null);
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
      setErr(`Звук не подключился: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };
  const button = (
    <Button variant="secondary" loading={busy} aria-pressed={on} iconStart={on ? <VolumeX /> : <Volume2 />} onClick={() => (on ? stop() : start())}>
      {on ? "Выключить звук" : "Слушать"}
    </Button>
  );
  return err ? <Tooltip content={err}>{button}</Tooltip> : button;
}

/* ---------------- transcript ---------------- */

type Item = { kind: "line"; ts: number; v: Line } | { kind: "hint"; ts: number; v: Hint };

function AgentMark({ size = "m" }: { size?: "s" | "m" }) {
  return (
    <span aria-hidden="true" className={cn("inline-flex shrink-0 items-center justify-center rounded-full bg-primary text-on-primary", size === "s" ? "size-350" : "size-450")}>
      <Bot className="size-200" />
    </span>
  );
}

function Transcript({ call, agent, fresh, lat, meta, infoOpen }: {
  call: Call; agent: AgentState; fresh: Set<string>; lat: Record<string, number>; meta: Meta | null; infoOpen: boolean;
}) {
  const box = useRef<HTMLElement>(null);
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
    <section
      ref={box}
      aria-label="Разговор"
      aria-live="polite"
      onScroll={(e) => { const t = e.currentTarget; stick.current = t.scrollHeight - t.scrollTop - t.clientHeight < 80; }}
      className="flex min-h-0 flex-1 flex-col gap-200 overflow-y-auto p-200 bp-200:p-300"
    >
      <div className={cn("flex flex-col gap-150", infoOpen && "bp-400:hidden")}>
        <CardInset className="gap-050">
          <p className="text-label-s text-text-muted">Цель звонка</p>
          <p className="text-body-m text-text">{call.params.goal}</p>
        </CardInset>
      </div>
      <p className="text-center text-caption text-text-subtle">Начало звонка, {started}</p>

      {items.length === 0 && active && (
        <p className="py-300 text-center text-body-m text-text-muted">
          {call.status === "dialing" ? "Набираю номер. Как только возьмут трубку, здесь появится разговор." : "Подключаю агента…"}
        </p>
      )}

      {items.map((it) =>
        it.kind === "line" ? (
          <Bubble key={`l${it.v.id}`} lang={call.language} line={it.v} name={names[it.v.speaker]} fresh={fresh.has(String(it.v.id))} pause={lat[String(it.v.id)]} ended={!active} />
        ) : (
          <HintRow key={`h${it.v.id ?? it.ts}`} hint={it.v} />
        ),
      )}

      {agent && active && (
        <div key={`${agent.role}-${agent.state}`} className={cn("flex animate-enter items-center gap-100 text-body-s text-text-muted", agent.role === "caller" && "flex-row-reverse")}>
          {agent.role === "caller" ? <AgentMark size="s" /> : <Avatar name={names.callee} size="s" decorative />}
          <Loader2 aria-hidden="true" className="size-200 animate-spin" />
          {agent.role === "caller" ? "Агент" : names.callee} {agent.state === "speaking" ? "говорит" : "думает"}
        </div>
      )}

      {call.error && <Alert tone="error" title="Звонок прервался">{call.error}</Alert>}

      {!active && <Summary call={call} meta={meta} />}
    </section>
  );
}

function Bubble({ line, lang, name, fresh, pause, ended }: { line: Line; lang: string; name: string; fresh: boolean; pause?: number; ended: boolean }) {
  const mine = line.speaker === "caller";
  const time = new Date(line.ts * 1000).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  return (
    <div className={cn("flex animate-enter items-end gap-100", mine && "flex-row-reverse")}>
      {mine ? <AgentMark /> : <Avatar name={name} decorative />}
      <div className={cn("flex max-w-overlay-400 min-w-0 flex-col gap-050", mine && "items-end")}>
        <span className="flex flex-wrap items-baseline gap-100 px-050 text-caption text-text-subtle">
          <span className="text-label-s text-text-muted">{name}</span>
          <span className="tabular-nums">{time}</span>
          {pause != null && (
            <Tooltip content="Сколько собеседник ждал ответа">
              <span tabIndex={0} className={cn("tabular-nums", pause > 2 && "text-warning")}>пауза {pause.toFixed(1).replace(".", ",")} с</span>
            </Tooltip>
          )}
        </span>
        <div className={cn("flex flex-col gap-050 rounded-300 px-200 py-150", mine ? "bg-info-subtle" : "bg-canvas")}>
          <p className={cn("text-body-l text-text", fresh && "animate-fade-in")}>
            {line.translation ?? (ended ? <span className="text-text-muted">Без перевода</span> : <span className="text-text-subtle">Перевожу…</span>)}
          </p>
          <p lang={lang} className="text-body-s text-text-muted">{line.text}</p>
        </div>
      </div>
    </div>
  );
}

function HintRow({ hint }: { hint: Hint }) {
  const action = hint.kind === "action";
  const who = hint.target === "callee" ? "компании" : "агенту";
  return (
    <div className="flex justify-center">
      <span className="inline-flex max-w-full items-center gap-100 rounded-full bg-sunken px-150 py-050 text-body-s text-text-muted">
        {action ? <Zap aria-hidden="true" className="size-200 shrink-0" /> : <Lightbulb aria-hidden="true" className="size-200 shrink-0" />}
        <span className="truncate"><span className="text-label-s text-text">{action ? "Команда" : "Подсказка"} {who}:</span> {hint.text}</span>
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
        : "Итога пока нет. Нажмите «Обновить итог».";
  return (
    <CardInset aria-label="Итог звонка" className="mt-150">
      <div className="flex items-center justify-between gap-100">
        <h2 className="text-title-s text-text">Итог звонка</h2>
        {hadTalk && meta?.gemini_key && (
          <IconButton label="Обновить итог" icon={<RefreshCw />} size="s" loading={busy} onClick={async () => {
            setBusy(true);
            try { await post(`/api/calls/${call.id}/summary`); } finally { setBusy(false); }
          }} />
        )}
      </div>
      <div className="flex flex-col gap-100 text-body-m text-text">
        {call.summary ? renderMarkdown(call.summary) : placeholder ? <p className="text-text-muted">{placeholder}</p> : <p className="text-text-muted">Подвожу итог разговора…</p>}
      </div>
    </CardInset>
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
    <Card aria-label="Подсказка агенту" className="shrink-0 gap-150">
      <div role="group" aria-label="Быстрые команды агенту" className="flex flex-wrap gap-100">
        {meta && Object.entries(meta.quick_actions).map(([key, label]) => (
          <Button key={key} variant="secondary" size="s" loading={sending === key} disabled={sending !== null && sending !== key} onClick={() => act(key)}>
            {label}
          </Button>
        ))}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); send(); }} className="flex items-end gap-100">
        <Textarea
          rows={1} maxRows={5} value={text} aria-label="Подсказка агенту"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
          placeholder="Подсказка агенту по-русски…"
        />
        <IconButton type="submit" variant="primary" label="Отправить подсказку" icon={<ArrowUp />} loading={sending === "hint"} disabled={!text.trim() || sending !== null} />
      </form>
      <div className="flex flex-wrap items-center gap-x-300 gap-y-100">
        <Switch label="Сказать в ближайшую паузу" checked={now} onCheckedChange={setNow} />
        {call.mode === "dialog" && (
          <Select size="s" aria-label="Кому подсказка" value={target} onValueChange={(v) => setTarget(v as Speaker)} className="w-auto">
            <SelectItem value="caller">Агенту</SelectItem>
            <SelectItem value="callee">«Компании» в тесте</SelectItem>
          </Select>
        )}
        {!live && <span className="text-body-s text-text-muted">Команды сработают, когда начнётся разговор</span>}
      </div>
      {err && <Alert tone="error" title="Не отправилось">{err}</Alert>}
    </Card>
  );
}

/* ---------------- info panel ---------------- */

function InfoPanel({ call }: { call: Call }) {
  const p = call.params;
  const facts = (p.context || "").split(/\n+|(?<=[.;])\s+/).map((s) => s.trim()).filter(Boolean);
  const rows: [string, string][] = [
    ["Режим", call.mode === "dialog" ? "Тестовый диалог" : "Реальный звонок"],
    ["Язык", LANG[call.language] ?? call.language],
    ...(p.phone_number ? [["Номер", p.phone_number] as [string, string]] : []),
    ["От имени", p.caller_name || "—"],
    ["Голос агента", p.caller_voice || "—"],
    ...(call.mode === "dialog" ? [["Голос компании", p.callee_voice || "—"] as [string, string]] : []),
  ];
  return (
    <Card aria-label="Детали звонка" className="hidden min-h-0 w-overlay-100 shrink-0 gap-300 overflow-y-auto bp-400:flex bp-200:p-200">
      <section className="flex flex-col gap-100">
        <h2 className="text-label-s text-text-muted">Цель</h2>
        <p className="text-title-s text-text">{p.goal}</p>
      </section>

      <section className="flex flex-col gap-100">
        <h2 className="text-label-s text-text-muted">Что агент может сообщить</h2>
        {facts.length ? (
          <ul className="flex flex-col gap-050">
            {facts.map((f, i) => <li key={i} className="rounded-200 bg-canvas px-150 py-100 text-body-s text-text">{f}</li>)}
          </ul>
        ) : (
          <p className="text-body-s text-text-muted">Фактов не задано: агент ничего о вас не расскажет.</p>
        )}
        <p className="text-caption text-text-subtle">Агент называет их, только если спросят.</p>
      </section>

      {call.mode === "dialog" && p.callee_persona && (
        <section className="flex flex-col gap-100">
          <h2 className="text-label-s text-text-muted">Как ведёт себя «компания»</h2>
          <p className="text-body-s text-text">{p.callee_persona}</p>
        </section>
      )}

      <section className="flex flex-col">
        <h2 className="pb-050 text-label-s text-text-muted">Параметры</h2>
        <dl className="flex flex-col divide-y divide-divider">
          {rows.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-150 py-100 text-body-s">
              <dt className="text-text-muted">{k}</dt><dd className="text-right text-label-s text-text">{v}</dd>
            </div>
          ))}
        </dl>
      </section>
    </Card>
  );
}
