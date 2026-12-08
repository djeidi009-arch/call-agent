import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Bot, ChevronDown, Loader2, Lock, PhoneOutgoing } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { post, type Call, type CallParams, type Meta, type Mode } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Button } from "./ui/button";
import { Input, NativeSelect, Textarea } from "./ui/input";

export type Draft = Partial<CallParams> & { mode?: Mode; language?: "vi" | "en" };

const STORE = "reshala:new-call-draft";
const DEFAULTS: Draft = { language: "vi", caller_name: "Nikita", caller_voice: "Puck", callee_voice: "Kore" };
const LANG_NAME = { vi: "по-вьетнамски", en: "по-английски" } as const;

// Gemini voice styles, as Google describes them, so the list is not just star names.
const VOICE_STYLE: Record<string, string> = {
  Zephyr: "яркий", Puck: "бодрый", Charon: "деловой", Kore: "уверенный", Fenrir: "живой",
  Leda: "молодой", Orus: "твёрдый", Aoede: "лёгкий", Callirrhoe: "спокойный", Autonoe: "яркий",
  Enceladus: "с придыханием", Iapetus: "чёткий", Umbriel: "спокойный", Algieba: "мягкий",
  Despina: "мягкий", Erinome: "чёткий", Algenib: "с хрипотцой", Rasalgethi: "деловой",
  Laomedeia: "бодрый", Achernar: "тихий", Alnilam: "твёрдый", Schedar: "ровный", Gacrux: "зрелый",
  Pulcherrima: "напористый", Achird: "дружелюбный", Zubenelgenubi: "непринуждённый",
  Vindemiatrix: "бережный", Sadachbia: "энергичный", Sadaltager: "знающий", Sulafat: "тёплый",
};
const voiceLabel = (v: string) => (VOICE_STYLE[v] ? `${v} — ${VOICE_STYLE[v]}` : v);

type Errors = Partial<Record<"goal" | "company" | "phone_number", string>>;

function friendly(message: string) {
  if (/fetch|network/i.test(message)) return "Сервер не отвечает. Проверьте, что приложение запущено, и попробуйте ещё раз.";
  if (/telephony|sip|trunk/i.test(message)) return "Телефония не отвечает. Попробуйте тестовый диалог или повторите позже.";
  return `Не получилось начать звонок: ${message}`;
}

function loadStored(): Draft | null {
  try { return JSON.parse(localStorage.getItem(STORE) ?? "null"); } catch { return null; }
}

export function NewCall({ meta, draft, onStarted, onBack }: {
  meta: Meta | null; draft: Draft | null; onStarted: (c: Call) => void; onBack?: () => void;
}) {
  const [mode, setMode] = useState<Mode>(draft?.mode ?? "dialog");
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [form, setForm] = useState<Draft>({});
  const formRef = useRef<HTMLFormElement>(null);
  const set = (k: keyof Draft) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    if (k in errors) setErrors((x) => ({ ...x, [k]: undefined }));
  };

  // A "call again" draft wins; otherwise pick up what was typed before leaving the form.
  useEffect(() => {
    const base = draft ?? loadStored() ?? {};
    setForm({ ...DEFAULTS, ...base });
    const m = base.mode ?? "dialog";
    setMode(m === "phone" && meta?.telephony ? "phone" : "dialog");
    setErrors({});
  }, [draft, meta?.telephony]);

  useEffect(() => {
    if (Object.keys(form).length) localStorage.setItem(STORE, JSON.stringify({ ...form, mode }));
  }, [form, mode]);

  const phone = mode === "phone";

  const validate = (): Errors => {
    const e: Errors = {};
    if ((form.goal ?? "").trim().length < 3) e.goal = "Опишите цель хотя бы парой слов.";
    if (!(form.company ?? "").trim()) e.company = "Укажите компанию: агент назовёт её в начале звонка.";
    if (phone && (form.phone_number ?? "").replace(/\D/g, "").length < 6) e.phone_number = "Нужен номер в международном формате, например +84 90 123 4567.";
    return e;
  };

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (busy) return;
    const found = validate();
    setErrors(found);
    const first = (["goal", "company", "phone_number"] as const).find((k) => found[k]);
    if (first) {
      formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
      return;
    }
    setBusy(true); setErr(null);
    try {
      const call = await post<Call>("/api/calls", { ...form, mode });
      localStorage.removeItem(STORE);
      onStarted(call);
    } catch (e) {
      setErr(friendly((e as Error).message));
    } finally {
      setBusy(false);
    }
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); submit(); }
  };

  const invalid = (k: keyof Errors) => ({
    name: k, "aria-invalid": errors[k] ? true : undefined, "aria-describedby": errors[k] ? `err-${k}` : undefined,
  });

  const voiceOptions = meta?.voices.map((v) => <option key={v} value={v}>{voiceLabel(v)}</option>);
  const next = phone
    ? <>Позвоним в <b className="font-semibold text-ink">{form.company?.trim() || "…"}</b> на номер <b className="font-semibold text-ink tabular">{form.phone_number?.trim() || "…"}</b>, говорим {LANG_NAME[form.language ?? "vi"]} от имени {form.caller_name?.trim() || "без имени"}.</>
    : <>Второй агент сыграет компанию, разговор пойдёт {LANG_NAME[form.language ?? "vi"]}. Вы увидите его по-русски и сможете подсказывать.</>;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-panel">
      <form ref={formRef} onSubmit={submit} onKeyDown={onKeyDown} noValidate className="@container grid w-full max-w-[920px] gap-8 px-4 py-6 sm:px-8 sm:py-8 xl:px-10">
        <div className="grid gap-2">
          {onBack && (
            <Button type="button" variant="ghost" size="sm" onClick={onBack} className="-ml-2 justify-self-start md:hidden">
              <ArrowLeft className="size-4" /> Звонки
            </Button>
          )}
          <h1 className="text-[26px] font-bold tracking-[-0.025em]">Новый звонок</h1>
          <p className="max-w-[60ch] text-[15px] leading-relaxed text-muted">
            Опишите, чего нужно добиться. Агент позвонит от вашего имени и будет вести разговор, а вы увидите его по-русски и сможете подсказывать.
          </p>
        </div>

        {meta && !meta.gemini_key && (
          <div role="alert" className="rounded-2xl border border-warn/25 bg-warn-soft px-4 py-3 text-[14px] text-warn">
            Не задан <code className="font-semibold">GOOGLE_API_KEY</code>: агенты не заговорят, перевода и итога не будет.
          </div>
        )}

        <div className="grid gap-6">
          <Row label="Как звоним" labelId="mode-label" top="@2xl:pt-[14px]">
            <div role="radiogroup" aria-labelledby="mode-label" className="grid gap-2.5 sm:grid-cols-2">
              <ModeCard
                checked={!phone} onSelect={() => setMode("dialog")} icon={Bot}
                title="Тестовый диалог" text="Второй агент играет компанию. Без телефонии и без затрат."
              />
              <ModeCard
                checked={phone} onSelect={() => setMode("phone")} icon={PhoneOutgoing} disabled={!meta?.telephony}
                title="Реальный звонок" text={meta?.telephony ? "Через SIP-транк на настоящий номер." : "Пока недоступно: нужно подключить телефонию."}
              />
            </div>
          </Row>

          <Row label="Цель звонка" htmlFor="f-goal" error={errors.goal} errorId="err-goal">
            <Textarea
              id="f-goal" {...invalid("goal")} rows={4} value={form.goal ?? ""} onChange={set("goal")}
              placeholder="Например: узнать, когда починят протечку в ванной в квартире 1205, и записать мастера на ближайшие дни"
            />
          </Row>

          <Row label="Куда звоним" htmlFor="f-company" error={errors.company} errorId="err-company">
            <Input id="f-company" {...invalid("company")} value={form.company ?? ""} onChange={set("company")} placeholder="Например, Vinhomes Grand Park" className="max-w-[420px]" />
          </Row>

          <AnimatePresence initial={false}>
            {phone && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }} className="-my-3 overflow-hidden py-3">
                <Row label="Номер телефона" htmlFor="f-phone" error={errors.phone_number} errorId="err-phone_number">
                  <Input id="f-phone" {...invalid("phone_number")} value={form.phone_number ?? ""} onChange={set("phone_number")} placeholder="+84 90 123 4567" inputMode="tel" autoComplete="tel" className="max-w-[188px] tabular" />
                </Row>
              </motion.div>
            )}
          </AnimatePresence>

          <Row label="Язык" labelId="lang-label">
            <Segmented
              labelledBy="lang-label" value={form.language ?? "vi"}
              onChange={(v) => setForm((f) => ({ ...f, language: v as Draft["language"] }))}
              options={[{ value: "vi", label: "Вьетнамский" }, { value: "en", label: "Английский" }]}
            />
          </Row>

          <Row
            label="Для агента" htmlFor="f-context"
            note={<><Lock className="mt-[3px] size-3.5 shrink-0 text-brand" strokeWidth={2} /> Агент назовёт это, только если компания спросит. Можно оставить пустым.</>}
          >
            <Textarea id="f-context" rows={2} value={form.context ?? ""} onChange={set("context")} placeholder="Что можно сообщить, если спросят: квартира 1205, корпус S2.03, удобно после 14:00" />
          </Row>
        </div>

        <section className="border-y border-line">
          <button type="button" onClick={() => setMore((v) => !v)} aria-expanded={more} aria-controls="voices-panel" className="flex w-full items-center gap-3 py-4 text-left">
            <span className="flex-1">
              <span className="block text-[14px] font-semibold">Голоса и персонаж</span>
              <span className="block text-[13px] text-muted">{form.caller_name || "Без имени"}, голос {form.caller_voice}{!phone && `; компания: ${form.callee_voice}`}</span>
            </span>
            <ChevronDown className={cn("size-[18px] text-muted transition-transform duration-300", more && "rotate-180")} />
          </button>
          <AnimatePresence initial={false}>
            {more && (
              <motion.div id="voices-panel" role="region" aria-label="Голоса и персонаж" initial={{ height: 0 }} animate={{ height: "auto" }} exit={{ height: 0 }} transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }} className="overflow-hidden">
                <div className="grid gap-6 pb-6 pt-2">
                  <Row label="Моё имя" htmlFor="f-name">
                    <Input id="f-name" value={form.caller_name ?? ""} onChange={set("caller_name")} className="max-w-[260px]" />
                  </Row>
                  <Row label="Мой голос" htmlFor="f-voice">
                    <div className="w-full max-w-[260px]"><NativeSelect id="f-voice" value={form.caller_voice} onChange={set("caller_voice")}>{voiceOptions}</NativeSelect></div>
                  </Row>
                  {!phone && (
                    <>
                      <Row label="Голос компании" htmlFor="f-callee-voice">
                        <div className="w-full max-w-[260px]"><NativeSelect id="f-callee-voice" value={form.callee_voice} onChange={set("callee_voice")}>{voiceOptions}</NativeSelect></div>
                      </Row>
                      <Row label="Сценарий теста" htmlFor="f-persona" note="Только для теста: как ведёт себя второй агент.">
                        <Textarea id="f-persona" rows={3} value={form.callee_persona ?? ""} onChange={set("callee_persona")} placeholder="Например: диспетчер занята, мастер свободен только через неделю, просит номер заявки" />
                      </Row>
                    </>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </section>

        <div className="sticky bottom-0 -mx-4 bg-panel/95 px-4 pb-4 pt-3 backdrop-blur-sm sm:static sm:mx-0 sm:bg-transparent sm:p-0 sm:backdrop-blur-none">
          <Row label="">
            <div className="grid gap-2.5">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <Button type="submit" size="lg" disabled={busy} aria-busy={busy} className="min-w-[180px]">
                  {busy ? <Loader2 className="size-[18px] animate-spin" /> : phone ? <PhoneOutgoing className="size-[18px]" /> : <Bot className="size-[18px]" />}
                  {busy ? "Запускаю…" : phone ? "Позвонить" : "Запустить диалог"}
                </Button>
                <span className="hidden text-[13px] text-faint sm:inline"><kbd className="font-sans">⌘</kbd> + Enter</span>
              </div>
              {err
                ? <p role="alert" className="text-[14px] text-danger">{err}</p>
                : <p className={cn("max-w-[62ch] text-[13px] leading-relaxed text-muted", !phone && "hidden sm:block")}>{next}</p>}
            </div>
          </Row>
        </div>
      </form>
    </div>
  );
}

/** Table-style form row (label column = width of the longest label, «Номер телефона», + 16px gap): label on the left on wide containers, above the control on narrow ones.
 *  The label keeps the baseline of the control's first line and never re-centres. */
function Row({ label, htmlFor, labelId, top = "@2xl:pt-[12px]", note, error, errorId, children }: {
  label: string; htmlFor?: string; labelId?: string; top?: string; note?: React.ReactNode;
  error?: string | null; errorId?: string; children: React.ReactNode;
}) {
  const Label = htmlFor ? "label" : "span";
  return (
    <div className="grid gap-1.5 @2xl:grid-cols-[113px_minmax(0,1fr)] @2xl:gap-x-4">
      {label ? (
        <Label htmlFor={htmlFor} id={labelId} className={cn("text-[14px] leading-5 text-ink @2xl:whitespace-nowrap", top)}>{label}</Label>
      ) : <span className="hidden @2xl:block" />}
      <div className="grid min-w-0 content-start gap-1.5">
        {children}
        {note && <p className="flex items-start gap-1.5 text-[13px] leading-snug text-muted">{note}</p>}
        {error && <p id={errorId} role="alert" className="text-[13px] font-medium text-danger">{error}</p>}
      </div>
    </div>
  );
}

function ModeCard({ checked, onSelect, icon: Icon, title, text, disabled }: {
  checked: boolean; onSelect: () => void; icon: typeof Bot; title: string; text: string; disabled?: boolean;
}) {
  return (
    <label
      className={cn(
        "relative flex cursor-pointer gap-3 rounded-2xl border bg-panel p-3.5 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-brand transition-[border-color,box-shadow,background-color] duration-200",
        checked ? "border-brand bg-brand-tint" : "border-line hover:border-line-strong",
        disabled && "cursor-not-allowed",
      )}
    >
      <input type="radio" name="mode" className="sr-only" checked={checked} disabled={disabled} onChange={onSelect} />
      <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl", checked ? "bg-brand text-white" : "bg-canvas text-muted", disabled && "bg-line/60 opacity-60")}>
        <Icon className="size-5" strokeWidth={1.75} />
      </span>
      <span className="grid gap-0.5">
        <span className={cn("text-[14px] font-bold", disabled && "text-muted")}>{title}</span>
        <span className="text-[13px] leading-snug text-muted">{text}</span>
      </span>
    </label>
  );
}

function Segmented({ value, onChange, options, labelledBy }: {
  value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; labelledBy: string;
}) {
  return (
    <div role="radiogroup" aria-labelledby={labelledBy} className="inline-flex h-11 w-fit justify-self-start rounded-xl bg-canvas p-1">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <label
            key={o.value}
            className={cn(
              "flex cursor-pointer items-center rounded-[9px] px-3.5 text-[14px] font-semibold transition-[background-color,color,box-shadow] duration-200 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-brand",
              on ? "bg-panel text-ink shadow-[0_1px_2px_rgb(16_24_40/0.08)]" : "text-muted hover:text-ink",
            )}
          >
            <input type="radio" name={labelledBy} className="sr-only" checked={on} onChange={() => onChange(o.value)} />
            {o.label}
          </label>
        );
      })}
    </div>
  );
}
