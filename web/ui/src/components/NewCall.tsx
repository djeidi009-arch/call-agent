import { useEffect, useRef, useState } from "react";
import { Bot, FileText, Paperclip, PhoneOutgoing, X } from "lucide-react";
import { post, type Call, type CallParams, type Meta, type Mode } from "@/lib/api";
import { callTitle } from "@/lib/call-title";
import { ROW } from "@/lib/form-row";
import { useSettings } from "@/lib/settings";
import { BackButton } from "./BackButton";
import { PageHeader } from "./patterns/page-header";
import { Alert } from "./ui/alert";
import { Button } from "./ui/button";
import { FormField } from "./ui/form-field";
import { IconButton } from "./ui/icon-button";
import { Input } from "./ui/input";
import { Radio, RadioGroup } from "./ui/radio-group";
import { Textarea } from "./ui/textarea";

export type Draft = Partial<CallParams> & { mode?: Mode; language?: "vi" | "en" };

/** White field with a hairline, as on the design canvas. */
const FIELD = "border-field bg-island rounded-300";
const STORE = "reshala:new-call-draft";
const DEFAULTS: Draft = { language: "vi" };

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
  meta: Meta | null; draft: Draft | null; mode: Mode; onStarted: (c: Call) => void; onBack: () => void;
  /** opens the test-dialog form (offered when telephony is not set up) */
  onTest: () => void;
}) {
  const settings = useSettings();
  const [busy, setBusy] = useState(false);
  // Прототип: бэкенд пока не читает приложенные документы.
  const canAttach = Boolean(import.meta.env.VITE_PROTOTYPE);
  const [files, setFiles] = useState<File[]>([]);
  const picker = useRef<HTMLInputElement>(null);
  const [err, setErr] = useState<string | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [form, setForm] = useState<Draft>({});
  const formRef = useRef<HTMLFormElement>(null);
  const set = (k: keyof Draft) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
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
      const call = await post<Call>("/api/calls", { ...form, ...settings, mode, title: callTitle(form.company ?? "", form.goal ?? "", ""), files: files.map((f) => ({ name: f.name, size: f.size })) });
      localStorage.removeItem(STORE);
      onStarted(call);
    } catch (e) {
      setErr(friendly((e as Error).message));
    } finally {
      setBusy(false);
    }
  };

  // The heading follows the form: «Звоним в парикмахерскую узнать цену» instead of the generic default.
  const title = callTitle(form.company ?? "", form.goal ?? "", phone ? "Новый звонок" : "Тестовый диалог");

  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col gap-400 overflow-y-auto p-200 bp-200:p-400">
      <PageHeader
        className="p-0"
        title={title}
        actions={<BackButton onClick={onBack} />}
      />
        <form ref={formRef} onSubmit={submit} noValidate className="grid max-w-container-100 gap-x-200 gap-y-300 bp-300:form-row">
          {meta && !meta.gemini_key && (
            <Alert className="bp-300:col-span-2" tone="warning" title="Не задан GOOGLE_API_KEY">Агенты не заговорят, перевода и итога не будет.</Alert>
          )}
          {noLine && (
            <Alert
              className="bp-300:col-span-2"
              tone="warning"
              title="Телефония не подключена"
              action={<Button variant="secondary" size="s" onClick={onTest}>Тестовый диалог</Button>}
            >
              Настоящий звонок пока не получится. Сценарий можно проверить в тестовом диалоге.
            </Alert>
          )}

          <FormField label="Цель звонка" className={ROW}>
            <Textarea
              className={FIELD}
              invalid={!!errors.goal}
              name="goal" rows={4} value={form.goal ?? ""} onChange={set("goal")}
              placeholder="Например: узнать, когда починят протечку в ванной в квартире 1205, и записать мастера на ближайшие дни"
            />
          </FormField>

          <FormField label="Куда звоним" className={ROW}>
            <Input invalid={!!errors.company} name="company" className={`max-w-overlay-300 ${FIELD}`} value={form.company ?? ""} onChange={set("company")} placeholder="Например, Vinhomes Grand Park" />
          </FormField>

          {phone && (
            <FormField label="Телефон" className={ROW}>
              <Input invalid={!!errors.phone_number} name="phone_number" type="tel" value={form.phone_number ?? ""} onChange={set("phone_number")} placeholder="+84 90 123 4567" inputMode="tel" autoComplete="tel" className={`max-w-overlay-100 tabular-nums ${FIELD}`} />
            </FormField>
          )}

          <RadioGroup
            label="Язык" appearance="segmented" orientation="horizontal" className={`${ROW} bp-300:*:justify-self-start`}
            value={form.language ?? "vi"}
            onValueChange={(v) => setForm((f) => ({ ...f, language: v as Draft["language"] }))}
          >
            <Radio value="vi" label="Вьетнамский" />
            <Radio value="en" label="Английский" />
          </RadioGroup>

          <FormField label="Для агента" className={ROW}>
            <Textarea className={FIELD} name="context" rows={2} value={form.context ?? ""} onChange={set("context")} placeholder="Квартира 1205, корпус S2.03, удобно после 14:00" />
          </FormField>

          {canAttach && (
            <FormField label="Документы" className={ROW}>
              <div className="flex flex-col items-start gap-100">
                <input
                  ref={picker} type="file" multiple hidden aria-label="Документы для агента"
                  accept=".pdf,.txt,.md,.doc,.docx,.png,.jpg,.jpeg"
                  onChange={(e) => { setFiles((x) => [...x, ...Array.from(e.target.files ?? [])]); e.target.value = ""; }}
                />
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
                <Button type="button" variant="secondary" iconStart={<Paperclip />} onClick={() => picker.current?.click()} className="border-field bg-island">
                  Прикрепить файлы
                </Button>
              </div>
            </FormField>
          )}

          {!phone && (
            <FormField label="Сценарий теста" hint="Как ведёт себя второй агент, который играет компанию." className={ROW}>
              <Textarea className={FIELD} name="callee_persona" rows={2} value={form.callee_persona ?? ""} onChange={set("callee_persona")} placeholder="Диспетчер занята, мастер свободен только через неделю, просит номер заявки" />
            </FormField>
          )}

          <div className={ROW}>
            <span aria-hidden="true" />
            <div className="flex flex-col items-start gap-150">
            <Button type="submit" size="l" loading={busy} disabled={noLine} iconStart={phone ? <PhoneOutgoing /> : <Bot />}>
              {phone ? "Позвонить" : "Запустить диалог"}
            </Button>
            {err && <Alert tone="error" title="Звонок не начался">{err}</Alert>}
            </div>
          </div>
        </form>
      </div>
    </>
  );
}
