import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowUp, Bot, Download, FileText, Paperclip, X, Lightbulb, Loader2, PanelRight, PhoneOff, RefreshCw, RotateCcw, Sparkles, Trash2, Volume2, VolumeX, Zap } from "lucide-react";
import { api, isActive, LANG, post, type Call, type Hint, type Line, type Meta, type Speaker } from "@/lib/api";
import { fmtClock } from "@/lib/format";
import { useCallStream, useElapsed, type AgentState } from "@/lib/hooks";
import { cn } from "@/lib/utils";
import { BackButton } from "./BackButton";
import { Orb } from "./Orb";
import { renderMarkdown } from "./markdown";
import { StatusBadge } from "./StatusBadge";
import { Alert } from "./ui/alert";
import { Avatar } from "./ui/avatar";
import { Button } from "./ui/button";
import { CardInset } from "./ui/card";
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
      <div className="flex flex-1 flex-col justify-center p-300">
        <EmptyState
          tone="error" title="Звонок не найден"
          description={/не найден|not found|404/i.test(error) ? "Возможно, его удалили." : error}
          action={<Button variant="secondary" onClick={onBack}>К списку</Button>}
        />
      </div>
    );
  }
  if (!call) {
    return (
      <SkeletonGroup label="Загружаю звонок" className="flex flex-1 flex-col gap-150 p-300">
        <div className="flex flex-col gap-100 pt-100 pb-050"><Skeleton className="h-400 w-1/3" /><Skeleton className="w-1/4" /></div>
        <Skeleton shape="block" className="flex-1 rounded-400" />
      </SkeletonGroup>
    );
  }

  const p = call.params;
  const meta2 = [call.mode === "dialog" ? "Тестовый диалог" : p.phone_number, LANG[call.language], fmtClock(seconds)].filter(Boolean).join(" · ");

  return (
    <>
      <div className="flex min-h-0 flex-1">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="flex min-h-0 flex-1 flex-col">
            <header className="flex shrink-0 flex-col gap-100 border-b border-divider px-200 py-200 bp-200:px-300">
              {/* Actions sit on the title's row, the status line goes below. */}
              <div className="flex flex-wrap items-center justify-between gap-x-200 gap-y-100">
                <div className="flex min-w-0 flex-1 items-center gap-150">
                  {active && <Orb agent={agent} />}
                  <h1 className="truncate text-title-l text-text">{call.title}</h1>
                </div>
                <div className="flex shrink-0 items-center gap-100">
                  <BackButton onClick={onBack} />
                  {active && <ListenButton callId={call.id} />}
                  {active && <Button variant="secondary" iconStart={<PhoneOff />} onClick={() => post(`/api/calls/${call.id}/stop`)} className="bg-error text-on-primary not-disabled:hover:bg-error">Завершить</Button>}
                  {!active && <IconButton label="Удалить звонок" icon={<Trash2 />} onClick={() => setConfirmDelete(true)} />}
                  <IconButton
                    label={infoOpen ? "Скрыть детали" : "Детали звонка"} icon={<PanelRight />}
                    aria-pressed={infoOpen} onClick={() => setInfoOpen((v) => !v)} className="hidden bp-400:inline-flex"
                  />
                </div>
              </div>
              <p className="flex min-w-0 items-center gap-100 text-body-s text-text-muted">
                <StatusBadge status={call.status} /><span className="truncate tabular-nums">{meta2}</span>
              </p>
            </header>
            <Transcript call={call} agent={agent} fresh={fresh} lat={lat} meta={meta} infoOpen={infoOpen} onRepeat={() => onRepeat(call)} />
          </div>
          {active && <Composer call={call} meta={meta} />}
        </div>
        <InfoPanel call={call} open={infoOpen} />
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
    <span aria-hidden="true" className={cn("inline-flex shrink-0 items-center justify-center rounded-full bg-text text-island", size === "s" ? "size-350" : "size-450")}>
      <Bot className="size-200" />
    </span>
  );
}

function Transcript({ call, agent, fresh, lat, meta, infoOpen, onRepeat }: {
  call: Call; agent: AgentState; fresh: Set<string>; lat: Record<string, number>; meta: Meta | null; infoOpen: boolean; onRepeat: () => void;
}) {
  const box = useRef<HTMLElement>(null);
  const stick = useRef(true);
  // Replies already in the call when it opens rise in one after another; live ones just appear.
  const initial = useRef(true);
  useEffect(() => { const t = setTimeout(() => { initial.current = false; }, 1500); return () => clearTimeout(t); }, []);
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
      className="flex min-h-0 flex-1 flex-col gap-100 overflow-y-auto p-200 bp-200:p-300"
    >
      <div className={cn("flex flex-col gap-150", infoOpen && "bp-400:hidden")}>
        <CardInset className="gap-050">
          <p className="text-label-s text-text-muted">Цель звонка</p>
          <p className="text-body-m text-text">{call.params.goal}</p>
        </CardInset>
      </div>
      <p className="text-center text-caption text-text-subtle">Начало звонка, {started}</p>

      {items.length === 0 && active && (
        <p className="shiny-text py-300 text-center text-body-m">
          {call.status === "dialing" ? "Набираю номер. Как только возьмут трубку, здесь появится разговор." : "Подключаю агента…"}
        </p>
      )}

      {items.map((it, i) => {
        return it.kind === "line" ? (
          <Bubble key={`l${it.v.id}`} lang={call.language} line={it.v} fresh={fresh.has(String(it.v.id))} pause={lat[String(it.v.id)]} ended={!active} delayMs={initial.current ? Math.min(i, 10) * 70 : 0} />
        ) : (
          <HintRow key={`h${it.v.id ?? it.ts}`} hint={it.v} />
        );
      })}

      {agent && active && (
        <div key={`${agent.role}-${agent.state}`} className={cn("flex animate-enter items-center gap-100 text-body-s text-text-muted", agent.role === "caller" && "flex-row-reverse")}>
          {agent.role === "caller" ? <AgentMark size="s" /> : <Avatar name={names.callee} size="s" decorative />}
          <Loader2 aria-hidden="true" className="size-200 animate-spin" />
          {agent.role === "caller" ? "Агент" : names.callee} {agent.state === "speaking" ? "говорит" : "думает"}
        </div>
      )}

      {call.error && <Alert tone="error" title="Звонок прервался">{call.error}</Alert>}

      {!active && <Summary call={call} meta={meta} />}
      {!active && (
        <Button variant="secondary" iconStart={<RotateCcw />} onClick={onRepeat} className="border-field mt-100 w-full shrink-0 bg-island">
          Позвонить ещё раз
        </Button>
      )}
    </section>
  );
}

function Bubble({ line, lang, fresh, pause, ended, delayMs = 0 }: { line: Line; lang: string; fresh: boolean; pause?: number; ended: boolean; delayMs?: number }) {
  const mine = line.speaker === "caller";
  const time = new Date(line.ts * 1000).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
  return (
    <div style={{ "--d": `${delayMs}ms` }} className={cn("flex animate-enter enter-stagger", mine ? "justify-end" : "justify-start")}>
      {/* Agent on the right, the other side on the left; the time sits in the bubble's bottom-right corner, as in Telegram. */}
      <div className={cn("flex max-w-overlay-400 min-w-0 flex-col gap-050 rounded-300 px-200 py-100", mine ? "bg-info-subtle" : "bg-canvas")}>
        <p className={cn("text-body-l text-text", fresh && "animate-fade-in")}>
          {line.translation ?? (ended ? <span className="text-text-muted">Без перевода</span> : <span className="shiny-text">Перевожу…</span>)}
        </p>
        <p lang={lang} className="text-body-s text-text-muted">{line.text}</p>
        <p className="flex items-baseline justify-end gap-100 text-caption tabular-nums text-text-subtle">
          {pause != null && (
            <Tooltip content="Сколько собеседник ждал ответа">
              <span tabIndex={0} className={cn(pause > 2 && "text-warning")}>пауза {pause.toFixed(1).replace(".", ",")} с</span>
            </Tooltip>
          )}
          <span>{time}</span>
        </p>
      </div>
    </div>
  );
}

function fileExt(name: string) {
  const m = /\.([a-z0-9]+)$/i.exec(name);
  return (m ? m[1] : "file").slice(0, 4).toUpperCase();
}

function fileSize(n: number) {
  return n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} КБ` : `${(n / 1024 / 1024).toFixed(1).replace(".", ",")} МБ`;
}

/** Файл в разговоре: градиентная «страница» с расширением, под ней ещё две, как стопка. */
function DocCard({ file }: { file: { name: string; size: number } }) {
  return (
    <div className="flex max-w-overlay-100 flex-col items-center gap-100 text-center">
      <div className="relative h-800 w-600">
        <span aria-hidden="true" className="absolute -top-050 -left-100 size-full rounded-300 bg-info-subtle" />
        <span aria-hidden="true" className="absolute -top-050 -left-050 size-full rounded-300 border-mark bg-island" />
        <span className="bg-cta absolute inset-0 flex items-center justify-center rounded-300 text-label-m font-600 text-on-primary shadow-100">
          {fileExt(file.name)}
        </span>
        <span aria-hidden="true" className="border-field absolute -right-100 -bottom-100 flex size-300 items-center justify-center rounded-full bg-island text-accent-text">
          <Download className="size-200" />
        </span>
      </div>
      <p className="max-w-full truncate text-caption text-text" title={file.name}>{file.name}</p>
      <p className="text-caption text-text-subtle">{fileSize(file.size)}</p>
    </div>
  );
}

function HintRow({ hint }: { hint: Hint }) {
  const action = hint.kind === "action";
  const who = hint.target === "callee" ? "компании" : "агенту";
  const time = new Date(hint.ts * 1000).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
  if (hint.files?.length) {
    return (
      <div className="flex animate-enter flex-col items-end gap-100 py-100">
        <p className="text-caption text-text-subtle">Вы · {time}</p>
        <ul aria-label="Файлы для агента" className="flex flex-wrap justify-end gap-300 pr-100">
          {hint.files.map((f, i) => <li key={`${f.name}${i}`}><DocCard file={f} /></li>)}
        </ul>
        <p className="max-w-overlay-400 rounded-300 bg-info-subtle px-200 py-100 text-body-l text-text">{hint.text}</p>
      </div>
    );
  }
  return (
    <div className="flex justify-center">
      <span className="inline-flex max-w-full items-center gap-100 rounded-300 bg-sunken px-150 py-050 text-body-s text-text-muted">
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
    <CardInset aria-label="Итог звонка" className="border-field mt-200 gap-150 rounded-400 bg-selected-mesh p-300 bp-200:p-300">
      <div className="flex items-center justify-between gap-100">
        <h2 className="flex items-center gap-100 text-title-s text-text"><Sparkles aria-hidden="true" className="size-250 text-accent-text" />Итог звонка</h2>
        {hadTalk && meta?.gemini_key && (
          <IconButton label="Обновить итог" icon={<RefreshCw />} size="s" loading={busy} onClick={async () => {
            setBusy(true);
            try { await post(`/api/calls/${call.id}/summary`); } finally { setBusy(false); }
          }} />
        )}
      </div>
      <div className="flex flex-col gap-100 text-body-l text-text marker:text-accent-text *:marker:text-accent-text">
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
  // Prototype only for now: the backend does not read attachments yet.
  const canAttach = Boolean(import.meta.env.VITE_PROTOTYPE);
  const [files, setFiles] = useState<File[]>([]);
  const picker = useRef<HTMLInputElement>(null);

  const send = async () => {
    const t = text.trim();
    if (!t && files.length === 0) return;
    setSending("hint"); setErr(null);
    try {
      const withFiles = files.length ? (t || "Учти приложенные файлы") : t;
      await post(`/api/calls/${call.id}/hint`, { text: withFiles, files: files.map((f) => ({ name: f.name, size: f.size })), now, target: call.mode === "dialog" ? target : "caller" });
      setText(""); setFiles([]);
    } catch (e) { setErr((e as Error).message); } finally { setSending(null); }
  };
  const act = async (key: string) => {
    setSending(key); setErr(null);
    try { await post(`/api/calls/${call.id}/action`, { action: key }); } catch (e) { setErr((e as Error).message); } finally { setSending(null); }
  };

  return (
    <section aria-label="Подсказка агенту" className="flex shrink-0 flex-col gap-150 border-t border-divider p-200 bp-200:px-300">
      <div role="group" aria-label="Быстрые команды агенту" className="flex flex-wrap gap-100">
        {meta && Object.entries(meta.quick_actions).map(([key, label]) => (
          <Button key={key} variant="secondary" size="s" loading={sending === key} disabled={sending !== null && sending !== key} onClick={() => act(key)} className="border-field rounded-300 bg-island">
            {label}
          </Button>
        ))}
      </div>
      {files.length > 0 && (
        <ul aria-label="Прикреплённые файлы" className="flex flex-wrap gap-100">
          {files.map((f, i) => (
            <li key={`${f.name}${i}`} className="flex max-w-overlay-200 items-center gap-100 rounded-200 bg-accent-subtle py-050 pr-050 pl-150 text-body-s text-accent-text">
              <FileText aria-hidden="true" className="size-200 shrink-0" />
              <span className="truncate">{f.name}</span>
              <IconButton label={`Убрать файл ${f.name}`} icon={<X />} variant="ghost" size="s" onClick={() => setFiles((x) => x.filter((_, j) => j !== i))} />
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={(e) => { e.preventDefault(); send(); }} className="relative">
        {canAttach && (
          <>
            <input
              ref={picker} type="file" multiple hidden aria-label="Файлы для агента"
              accept=".pdf,.txt,.md,.doc,.docx,.png,.jpg,.jpeg"
              onChange={(e) => { setFiles((x) => [...x, ...Array.from(e.target.files ?? [])]); e.target.value = ""; }}
            />
            <IconButton type="button" variant="ghost" size="s" label="Прикрепить файл" icon={<Paperclip />} onClick={() => picker.current?.click()} className="absolute bottom-100 left-100 text-text-muted" />
          </>
        )}
        <Textarea
          rows={1} maxRows={5} value={text} aria-label="Подсказка агенту"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
          placeholder="Подсказка агенту по-русски…"
          className={cn("border-field rounded-300 bg-island py-150 pr-600", canAttach && "pl-600")}
        />
        <IconButton
          type="submit" variant="ghost" size="s" label="Отправить подсказку" icon={<ArrowUp />}
          loading={sending === "hint"} disabled={(!text.trim() && files.length === 0) || sending !== null}
          className="absolute right-100 bottom-100 text-text-muted"
        />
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
    </section>
  );
}

/* ---------------- info panel ---------------- */

function InfoPanel({ call, open }: { call: Call; open: boolean }) {
  const p = call.params;
  const facts = (p.context || "").split(/\n+|(?<=[.;])\s+/).map((s) => s.trim()).filter(Boolean);
  return (
    // The panel slides shut and open: the outer box animates its width, the inner one keeps its size so the text does not reflow.
    <aside
      aria-label="Детали звонка" aria-hidden={!open} inert={!open}
      className={cn("hidden min-h-0 shrink-0 overflow-hidden border-divider transition-all duration-300 ease-100 bp-400:block", open ? "w-overlay-100 border-l opacity-100" : "w-0 border-l-0 opacity-0")}
    >
      <div className="flex h-full w-overlay-100 flex-col gap-300 overflow-y-auto p-200">
      <section className="flex flex-col gap-100">
        <h2 className="text-title-s text-text">Цель</h2>
        <p className="text-body-m text-text-muted">{p.goal}</p>
      </section>

      <section className="flex flex-col gap-100">
        <h2 className="text-title-s text-text">Что узнали</h2>
        {call.summary ? (
          <div className="flex flex-col gap-100 text-body-m text-text">{renderMarkdown(call.summary)}</div>
        ) : (
          <p className="text-body-m text-text-muted">Пока ничего: детали появятся по ходу разговора.</p>
        )}
      </section>

      {facts.length > 0 && (
        <section className="flex flex-col gap-100">
          <h2 className="text-title-s text-text">Что агент может сообщить</h2>
          <ul className="flex list-disc flex-col gap-050 pl-250 text-body-m text-text">
            {facts.map((f, i) => <li key={i}>{f}</li>)}
          </ul>
        </section>
      )}

      {call.mode === "dialog" && p.callee_persona && (
        <section className="flex flex-col gap-100">
          <h2 className="text-title-s text-text">Как ведёт себя «компания»</h2>
          <p className="text-body-m text-text-muted">{p.callee_persona}</p>
        </section>
      )}
      </div>
    </aside>
  );
}
