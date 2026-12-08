import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, Bot, Loader2, Lock, PhoneOutgoing } from "lucide-react";
import { post, type Call, type CallParams, type Meta, type Mode } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Row } from "./FormRow";
import { useSettings } from "@/lib/settings";
import { Textarea } from "./ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "./ui/toggle-group";

export type Draft = Partial<CallParams> & { mode?: Mode; language?: "vi" | "en" };

const STORE = "reshala:new-call-draft";
const DEFAULTS: Draft = { language: "vi" };
const LANG_NAME = { vi: "по-вьетнамски", en: "по-английски" } as const;


type Errors = Partial<Record<"goal" | "company" | "phone_number", string>>;

function friendly(message: string) {
  if (/fetch|network/i.test(message)) return "Сервер не отвечает. Проверьте, что приложение запущено, и попробуйте ещё раз.";
  if (/telephony|sip|trunk/i.test(message)) return "Телефония не отвечает. Попробуйте тестовый диалог или повторите позже.";
  return `Не получилось начать звонок: ${message}`;
}

function loadStored(): Draft | null {
  try { return JSON.parse(localStorage.getItem(STORE) ?? "null"); } catch { return null; }
}

export function NewCall({ meta, draft, mode, onStarted, onBack, onTest }: {
  meta: Meta | null; draft: Draft | null; mode: Mode; onStarted: (c: Call) => void; onBack?: () => void;
  /** opens the same form as a test dialog (used when telephony is not set up) */
  onTest?: () => void;
}) {
  const settings = useSettings();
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
    const { mode: _m, ...rest } = base;
    setForm({ ...DEFAULTS, ...rest });
    setErrors({});
  }, [draft]);

  useEffect(() => {
    if (Object.keys(form).length) localStorage.setItem(STORE, JSON.stringify(form));
  }, [form]);

  const phone = mode === "phone";
  const noLine = phone && meta !== null && !meta.telephony;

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
      const call = await post<Call>("/api/calls", { ...form, ...settings, mode });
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

  const next = phone
    ? form.company?.trim() && form.phone_number?.trim()
      ? <>Позвоним в <b className="font-semibold text-ink">{form.company.trim()}</b> на номер <b className="font-semibold text-ink tabular">{form.phone_number.trim()}</b>, говорим {LANG_NAME[form.language ?? "vi"]} от имени {settings.caller_name.trim() || "без имени"}.</>
      : <>Агент заговорит {LANG_NAME[form.language ?? "vi"]} от имени {settings.caller_name.trim() || "без имени"}.</>
    : <>Второй агент сыграет компанию, разговор пойдёт {LANG_NAME[form.language ?? "vi"]}.</>;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-panel">
      <form ref={formRef} onSubmit={submit} onKeyDown={onKeyDown} noValidate className="@container grid w-full max-w-[920px] gap-8 px-4 py-6 sm:px-8 sm:py-8 xl:px-10">
        <div className="grid gap-2">
          {onBack && (
            <Button type="button" variant="ghost" size="sm" onClick={onBack} className="-ml-2 justify-self-start md:hidden">
              <ArrowLeft className="size-4" /> Звонки
            </Button>
          )}
          <h1 className="text-[26px] font-bold tracking-[-0.025em]">{phone ? "Новый звонок" : "Тестовый диалог"}</h1>
          <p className="text-[15px] leading-relaxed text-muted">
            {phone
              ? "Агент позвонит от вашего имени. Вы увидите разговор по-русски и сможете подсказывать."
              : "Без телефонии и без затрат: второй агент сыграет компанию, чтобы проверить цель и сценарий."}
          </p>
        </div>

        {meta && !meta.gemini_key && (
          <div role="alert" className="rounded-2xl border border-warn/25 bg-warn-soft px-4 py-3 text-[14px] text-warn">
            Не задан <code className="font-semibold">GOOGLE_API_KEY</code>: агенты не заговорят, перевода и итога не будет.
          </div>
        )}

        {noLine && (
          <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border border-warn/25 bg-warn-soft px-4 py-3 text-[14px] text-warn">
            <span className="flex-1">Телефония не подключена, поэтому настоящий звонок пока не получится.</span>
            {onTest && <button type="button" onClick={onTest} className="font-semibold underline underline-offset-2">Проверить в тестовом диалоге</button>}
          </div>
        )}

        <div className="grid gap-6">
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
            <ToggleGroup
              type="single" spacing={1} aria-labelledby="lang-label" value={form.language ?? "vi"}
              onValueChange={(v) => v && setForm((f) => ({ ...f, language: v as Draft["language"] }))}
              className="h-11 rounded-xl bg-canvas p-1"
            >
              {([["vi", "Вьетнамский"], ["en", "Английский"]] as const).map(([v, label]) => (
                <ToggleGroupItem
                  key={v} value={v}
                  className="h-9 rounded-[9px] px-3.5 text-[14px] font-semibold text-muted hover:bg-transparent hover:text-ink data-[state=on]:bg-panel data-[state=on]:text-ink data-[state=on]:shadow-[0_1px_2px_rgb(16_24_40/0.08)]"
                >
                  {label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </Row>

          <Row
            label="Для агента" htmlFor="f-context"
            note={<><Lock className="mt-[3px] size-3.5 shrink-0 text-faint" strokeWidth={2} /> Агент назовёт это, только если компания спросит. Можно оставить пустым.</>}
          >
            <Textarea id="f-context" rows={2} value={form.context ?? ""} onChange={set("context")} placeholder="Что можно сообщить, если спросят: квартира 1205, корпус S2.03, удобно после 14:00" />
          </Row>
        </div>

        {!phone && (
          <Row label="Сценарий теста" htmlFor="f-persona" note="Как ведёт себя второй агент, который играет компанию.">
            <Textarea id="f-persona" rows={2} value={form.callee_persona ?? ""} onChange={set("callee_persona")} placeholder="Например: диспетчер занята, мастер свободен только через неделю, просит номер заявки" />
          </Row>
        )}

        <div className="sticky bottom-0 -mx-4 bg-panel/95 px-4 pb-4 pt-3 backdrop-blur-sm sm:static sm:mx-0 sm:bg-transparent sm:p-0 sm:backdrop-blur-none">
            <div className="flex flex-col gap-x-5 gap-y-2 sm:flex-row sm:items-center">
              <Button type="submit" size="lg" disabled={busy || noLine} aria-busy={busy} className="shrink-0 sm:min-w-[180px]">
                {busy ? <Loader2 className="size-[18px] animate-spin" /> : phone ? <PhoneOutgoing className="size-[18px]" /> : <Bot className="size-[18px]" />}
                {busy ? "Запускаю…" : phone ? "Позвонить" : "Запустить диалог"}
              </Button>
              {err
                ? <p role="alert" className="text-[14px] text-danger">{err}</p>
                : <p className={cn("max-w-[56ch] text-[13px] leading-snug text-muted", !phone && "hidden sm:block")}>{next}</p>}
            </div>
        </div>
      </form>
    </div>
  );
}
