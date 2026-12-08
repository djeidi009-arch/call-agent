import { useState } from "react";
import { Check } from "lucide-react";
import type { Meta } from "@/lib/api";
import { ROW } from "@/lib/form-row";
import { loadSettings, saveSettings, voiceLabel, type Settings as S } from "@/lib/settings";
import { BackButton } from "./BackButton";
import { PageHeader } from "./patterns/page-header";
import { Card } from "./ui/card";
import { FormField } from "./ui/form-field";
import { Input } from "./ui/input";
import { Select, SelectItem } from "./ui/select";

/** Voices and persona: set once, used by every call and test dialog. Saved as you change it. */
export function Settings({ meta, onBack }: { meta: Meta | null; onBack: () => void }) {
  const [s, setS] = useState<S>(loadSettings);
  const [saved, setSaved] = useState(false);
  const update = (patch: Partial<S>) => {
    const next = { ...s, ...patch };
    setS(next); saveSettings(next); setSaved(true);
  };
  const voices = (key: "caller_voice" | "callee_voice") =>
    (meta?.voices ?? [s[key]]).map((v) => <SelectItem key={v} value={v}>{voiceLabel(v)}</SelectItem>);

  return (
    <>
      <Card className="min-h-0 gap-300 overflow-y-auto">
      <PageHeader
        className="p-0"
        title="Голоса и персонаж"
        description="От чьего имени говорит агент и какими голосами. Действует для всех новых звонков."
        actions={<BackButton onClick={onBack} />}
      />
        <div style={{ "--label-w": "8.5rem" }} className="flex max-w-overlay-400 flex-col gap-300">
          <FormField label="Моё имя" hint="Агент представится этим именем." className={ROW}>
            <Input value={s.caller_name} onChange={(e) => update({ caller_name: e.target.value })} />
          </FormField>
          <FormField label="Мой голос" className={ROW}>
            <Select value={s.caller_voice} onValueChange={(v) => update({ caller_voice: v })}>{voices("caller_voice")}</Select>
          </FormField>
          <FormField label="Голос компании" hint="Только для тестовых диалогов: так звучит второй агент." className={ROW}>
            <Select value={s.callee_voice} onValueChange={(v) => update({ callee_voice: v })}>{voices("callee_voice")}</Select>
          </FormField>
          <p aria-live="polite" className="flex min-h-250 items-center gap-050 text-body-s text-text-muted">
            {saved && <><Check aria-hidden="true" className="size-200" /> Сохранено</>}
          </p>
        </div>
      </Card>
    </>
  );
}
