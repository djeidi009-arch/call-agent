import { useEffect, useState } from "react";
import { Bot, ChevronDown, PhoneOutgoing } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { post, type Call, type CallParams, type Meta, type Mode } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Button } from "./ui/button";
import { Field, Input, NativeSelect, Textarea } from "./ui/input";

export type Draft = Partial<CallParams> & { mode?: Mode; language?: "vi" | "en" };

export function NewCall({ meta, draft, onStarted }: { meta: Meta | null; draft: Draft | null; onStarted: (c: Call) => void }) {
  const [mode, setMode] = useState<Mode>(draft?.mode ?? "dialog");
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [form, setForm] = useState<Draft>({});
  const set = (k: keyof Draft) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  useEffect(() => {
    setForm({ language: "vi", caller_name: "Nikita", caller_voice: "Puck", callee_voice: "Kore", ...(draft ?? {}) });
    setMode(draft?.mode === "phone" && meta?.telephony ? "phone" : draft?.mode ?? "dialog");
  }, [draft, meta?.telephony]);

  const phone = mode === "phone";
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr(null);
    try {
      onStarted(await post<Call>("/api/calls", { ...form, mode }));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-canvas">
      <form onSubmit={submit} className="mx-auto grid max-w-[680px] gap-6 px-4 py-8 sm:px-8 sm:py-10">
        <div className="grid gap-2">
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

        <fieldset className="grid gap-2.5">
          <legend className="mb-2.5 text-[13px] font-semibold">Как звоним</legend>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <ModeCard
              checked={!phone} onSelect={() => setMode("dialog")} icon={Bot}
              title="Тестовый диалог" text="Второй агент играет компанию. Без телефонии и без затрат."
            />
            <ModeCard
              checked={phone} onSelect={() => setMode("phone")} icon={PhoneOutgoing} disabled={!meta?.telephony}
              title="Реальный звонок" text={meta?.telephony ? "Через SIP-транк на настоящий номер." : "Телефония не настроена в .env."}
            />
          </div>
        </fieldset>

        <section className="grid gap-4 rounded-[22px] bg-panel p-5 shadow-[var(--shadow-panel)] sm:p-6">
          <div className="grid gap-4 sm:grid-cols-[1fr_180px]">
            <Field label="Куда звоним">
              <Input value={form.company ?? ""} onChange={set("company")} placeholder="Например, управляющая компания Vinhomes" />
            </Field>
            <Field label="Язык разговора">
              <NativeSelect value={form.language} onChange={set("language")}>
                <option value="vi">Вьетнамский</option>
                <option value="en">Английский</option>
              </NativeSelect>
            </Field>
          </div>

          <AnimatePresence initial={false}>
            {phone && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }} className="overflow-hidden">
                <Field label="Номер телефона">
                  <Input value={form.phone_number ?? ""} onChange={set("phone_number")} placeholder="+84 …" inputMode="tel" required={phone} className="tabular" />
                </Field>
              </motion.div>
            )}
          </AnimatePresence>

          <Field label="Цель звонка">
            <Textarea
              required minLength={3} rows={3} value={form.goal ?? ""} onChange={set("goal")}
              placeholder="Например: узнать, когда починят протечку в ванной в квартире 1205, и записать мастера на ближайшие дни"
            />
          </Field>
          <Field label="Что агент может сообщить" hint="называет только если спросят">
            <Textarea rows={3} value={form.context ?? ""} onChange={set("context")} placeholder="Квартира 1205, корпус S2.03. Удобно после 14:00." />
          </Field>
        </section>

        <section className="rounded-[22px] bg-panel shadow-[var(--shadow-panel)]">
          <button type="button" onClick={() => setMore((v) => !v)} aria-expanded={more} className="flex w-full items-center gap-3 px-5 py-4 text-left sm:px-6">
            <span className="flex-1">
              <span className="block text-[14px] font-semibold">Голоса и персонаж</span>
              <span className="block text-[13px] text-muted">{form.caller_name || "Без имени"}, голос {form.caller_voice}{!phone && `; компания: ${form.callee_voice}`}</span>
            </span>
            <ChevronDown className={cn("size-[18px] text-muted transition-transform duration-300", more && "rotate-180")} />
          </button>
          <AnimatePresence initial={false}>
            {more && (
              <motion.div initial={{ height: 0 }} animate={{ height: "auto" }} exit={{ height: 0 }} transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }} className="overflow-hidden">
                <div className="grid gap-4 border-t border-line px-5 pb-5 pt-4 sm:px-6">
                  <div className="grid gap-4 sm:grid-cols-3">
                    <Field label="Моё имя"><Input value={form.caller_name ?? ""} onChange={set("caller_name")} /></Field>
                    <Field label="Мой голос">
                      <NativeSelect value={form.caller_voice} onChange={set("caller_voice")}>{meta?.voices.map((v) => <option key={v}>{v}</option>)}</NativeSelect>
                    </Field>
                    {!phone && (
                      <Field label="Голос компании">
                        <NativeSelect value={form.callee_voice} onChange={set("callee_voice")}>{meta?.voices.map((v) => <option key={v}>{v}</option>)}</NativeSelect>
                      </Field>
                    )}
                  </div>
                  {!phone && (
                    <Field label="Как ведёт себя «компания» в тесте">
                      <Textarea rows={3} value={form.callee_persona ?? ""} onChange={set("callee_persona")} placeholder="Например: диспетчер занята, мастер свободен только через неделю, просит номер заявки" />
                    </Field>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </section>

        <div className="flex flex-wrap items-center gap-4">
          <Button type="submit" size="lg" disabled={busy} className="min-w-[180px]">
            {phone ? <PhoneOutgoing className="size-[18px]" /> : <Bot className="size-[18px]" />}
            {busy ? "Запускаю…" : phone ? "Позвонить" : "Запустить диалог"}
          </Button>
          {err && <span role="alert" className="text-[14px] text-danger">{err}</span>}
        </div>
      </form>
    </div>
  );
}

function ModeCard({ checked, onSelect, icon: Icon, title, text, disabled }: {
  checked: boolean; onSelect: () => void; icon: typeof Bot; title: string; text: string; disabled?: boolean;
}) {
  return (
    <label
      className={cn(
        "relative flex cursor-pointer gap-3.5 rounded-[18px] border bg-panel p-4 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-brand transition-[border-color,box-shadow,background-color] duration-200",
        checked ? "border-brand bg-brand-tint ring-4 ring-brand/10" : "border-line hover:border-line-strong",
        disabled && "cursor-not-allowed bg-canvas",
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
