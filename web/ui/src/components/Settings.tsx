import { useState } from "react";
import { ArrowLeft, Check } from "lucide-react";
import type { Meta } from "@/lib/api";
import { loadSettings, saveSettings, voiceLabel, type Settings as S } from "@/lib/settings";
import { Row } from "./FormRow";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";

/** Voices and persona: set once, used by every call and test dialog. Saved as you change it. */
export function Settings({ meta, onBack }: { meta: Meta | null; onBack?: () => void }) {
  const [s, setS] = useState<S>(loadSettings);
  const [saved, setSaved] = useState(false);
  const update = (patch: Partial<S>) => {
    const next = { ...s, ...patch };
    setS(next); saveSettings(next); setSaved(true);
  };
  const voice = (id: string, key: "caller_voice" | "callee_voice") => (
    <Select value={s[key]} onValueChange={(v) => update({ [key]: v })}>
      <SelectTrigger id={id} className="w-full max-w-[260px]"><SelectValue /></SelectTrigger>
      <SelectContent position="popper" sideOffset={6} className="max-h-72 w-[var(--radix-select-trigger-width)]">
        {(meta?.voices ?? [s[key]]).map((v) => <SelectItem key={v} value={v}>{voiceLabel(v)}</SelectItem>)}
      </SelectContent>
    </Select>
  );

  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-panel">
      <div style={{ "--label-w": "112px" } as React.CSSProperties} className="@container grid w-full max-w-[920px] gap-8 px-4 py-6 sm:px-8 sm:py-8 xl:px-10">
        <div className="grid gap-2">
          {onBack && (
            <Button type="button" variant="ghost" size="sm" onClick={onBack} className="-ml-2 justify-self-start md:hidden">
              <ArrowLeft className="size-4" /> Звонки
            </Button>
          )}
          <h1 className="text-[26px] font-bold tracking-[-0.025em]">Голоса и персонаж</h1>
          <p className="text-[15px] leading-relaxed text-muted">От чьего имени говорит агент и какими голосами. Действует для всех новых звонков.</p>
        </div>
        <div className="grid gap-6">
          <Row label="Моё имя" htmlFor="s-name" note="Агент представится этим именем.">
            <Input id="s-name" value={s.caller_name} onChange={(e) => update({ caller_name: e.target.value })} className="max-w-[260px]" />
          </Row>
          <Row label="Мой голос" htmlFor="s-voice">{voice("s-voice", "caller_voice")}</Row>
          <Row label="Голос компании" htmlFor="s-callee" note="Только для тестовых диалогов: так звучит второй агент.">{voice("s-callee", "callee_voice")}</Row>
        </div>
        <p aria-live="polite" className="flex h-5 items-center gap-1.5 text-[13px] text-muted">
          {saved && <><Check className="size-4" strokeWidth={2} /> Сохранено</>}
        </p>
      </div>
    </div>
  );
}
