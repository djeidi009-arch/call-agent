import { Bot, Languages, PhoneCall, PhoneOutgoing, Plus, Radio, SlidersHorizontal } from "lucide-react";
import type { Meta } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Button } from "./ui/button";

export type Filter = "all" | "live" | "phone" | "dialog";

export const FILTERS: { id: Filter; label: string; icon: typeof PhoneCall }[] = [
  { id: "all", label: "Все звонки", icon: PhoneCall },
  { id: "live", label: "Идут сейчас", icon: Radio },
  { id: "phone", label: "Реальные", icon: PhoneOutgoing },
  { id: "dialog", label: "Тестовые диалоги", icon: Bot },
];

export function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex size-9 items-center justify-center rounded-[11px] bg-ink text-white">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M5 4h3l2 5-2.5 1.5a11 11 0 0 0 6 6L15 14l5 2v3a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" />
          <path d="M15 3.5a6 6 0 0 1 5.5 5.5" />
        </svg>
      </span>
      <span className="text-[17px] font-bold tracking-[-0.02em]">Решала</span>
    </div>
  );
}

export function Sidebar({
  meta, filter, counts, onFilter, onNew, newActive, onSettings, settingsActive,
}: {
  onSettings: () => void;
  settingsActive: boolean;
  meta: Meta | null;
  filter: Filter;
  counts: Record<Filter, number>;
  onFilter: (f: Filter) => void;
  onNew: () => void;
  newActive: boolean;
}) {
  return (
    <aside className="hidden w-[236px] shrink-0 flex-col gap-6 px-2 py-3 lg:flex">
      <div className="px-2"><Logo /></div>
      <Button onClick={onNew} size="lg" variant="outline" aria-current={newActive ? "page" : undefined} className="w-full border-line">
        <Plus className="size-[18px]" strokeWidth={2.25} />
        Новый звонок
      </Button>
      <nav aria-label="Звонки" className="grid grid-cols-[minmax(0,1fr)] gap-0.5">
        {FILTERS.map(({ id, label, icon: Icon }) => {
          const active = filter === id && !settingsActive;
          return (
            <button
              key={id}
              onClick={() => onFilter(id)}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex h-10 items-center gap-3 rounded-xl px-3 text-left text-[14px] font-semibold transition-colors duration-200",
                active ? "bg-panel text-ink shadow-[0_1px_2px_rgb(16_24_40/0.06)]" : "text-muted hover:bg-panel/60 hover:text-ink",
              )}
            >
              <Icon className={cn("size-[18px]", active ? "text-ink" : "")} strokeWidth={1.75} />
              <span className="flex-1 truncate">{label}</span>
              {counts[id] > 0 && (
                <span className={cn("tabular inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[12px]", id === "live" ? "bg-brand font-semibold text-white" : "text-faint")}>
                  {counts[id]}
                </span>
              )}
            </button>
          );
        })}
        <button
          onClick={onSettings}
          aria-current={settingsActive ? "page" : undefined}
          className={cn(
            "flex h-10 items-center gap-3 rounded-xl px-3 text-left text-[14px] font-semibold transition-colors duration-200",
            settingsActive ? "bg-panel text-ink shadow-[0_1px_2px_rgb(16_24_40/0.06)]" : "text-muted hover:bg-panel/60 hover:text-ink",
          )}
        >
          <SlidersHorizontal className="size-[18px]" strokeWidth={1.75} />
          <span className="flex-1 truncate">Голоса и персонаж</span>
        </button>
      </nav>

      <div className="mt-auto grid gap-3 rounded-2xl bg-panel/70 p-3.5">
        <span className="text-[12px] font-semibold text-muted">Система</span>
        <SystemRow ok={!!meta?.telephony} icon={PhoneOutgoing} on="Телефония подключена" off="Телефония не настроена" />
        <SystemRow ok={!!meta?.gemini_key} icon={Languages} on="Перевод работает" off="Нет GOOGLE_API_KEY" />
      </div>
    </aside>
  );
}

function SystemRow({ ok, icon: Icon, on, off }: { ok: boolean; icon: typeof PhoneCall; on: string; off: string }) {
  return (
    <div className="flex items-center gap-2.5 text-[13px] font-medium">
      <Icon className={cn("size-4", ok ? "text-muted" : "text-warn")} strokeWidth={1.75} />
      <span className={ok ? "text-ink" : "text-warn"}>{ok ? on : off}</span>
    </div>
  );
}
