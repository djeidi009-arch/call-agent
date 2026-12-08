import type { MouseEvent, ReactNode } from "react";
import { Bot, PhoneCall, PhoneOutgoing, Plus, Radio, SlidersHorizontal } from "lucide-react";
import type { Meta } from "@/lib/api";
import { Badge, Counter } from "./ui/badge";
import { Button } from "./ui/button";
import { Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarHeader, SidebarItem } from "./ui/sidebar";

export type Filter = "all" | "live" | "phone" | "dialog";

export const FILTERS: { id: Filter; label: string; icon: ReactNode }[] = [
  { id: "all", label: "Все звонки", icon: <PhoneCall /> },
  { id: "live", label: "Идут сейчас", icon: <Radio /> },
  { id: "phone", label: "Реальные", icon: <PhoneOutgoing /> },
  { id: "dialog", label: "Тестовые диалоги", icon: <Bot /> },
];

export function Logo() {
  return (
    <div className="flex items-center gap-150">
      <span aria-hidden="true" className="inline-flex size-450 items-center justify-center rounded-200 bg-primary text-on-primary">
        <PhoneCall className="size-250" />
      </span>
      <span className="text-title-m text-text">Решала</span>
    </div>
  );
}

/** Same-page navigation: keep the link for middle-click, switch state on a plain click. */
const go = (fn: () => void) => (e: MouseEvent) => { e.preventDefault(); fn(); };

export function AppSidebar({
  meta, filter, counts, onFilter, onNew, onSettings, settingsActive,
}: {
  meta: Meta | null;
  filter: Filter;
  counts: Record<Filter, number>;
  onFilter: (f: Filter) => void;
  onNew: () => void;
  onSettings: () => void;
  settingsActive: boolean;
}) {
  return (
    <Sidebar label="Решала">
      <SidebarHeader><Logo /></SidebarHeader>
      <Button variant="secondary" iconStart={<Plus />} onClick={onNew} className="w-full">Новый звонок</Button>
      <SidebarContent>
        <SidebarGroup title="Звонки">
          {FILTERS.map((f) => (
            <SidebarItem
              key={f.id}
              href={`/?filter=${f.id}`}
              icon={f.icon}
              active={!settingsActive && filter === f.id}
              onClick={go(() => onFilter(f.id))}
              badge={
                f.id === "live"
                  ? <Counter value={counts.live} label="идут сейчас" />
                  : counts[f.id] > 0 ? <span className="text-label-s tabular-nums text-text-subtle">{counts[f.id]}</span> : null
              }
            >
              {f.label}
            </SidebarItem>
          ))}
        </SidebarGroup>
        <SidebarGroup title="Настройки">
          <SidebarItem href="/?settings" icon={<SlidersHorizontal />} active={settingsActive} onClick={go(onSettings)}>
            Голоса и персонаж
          </SidebarItem>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="gap-100 px-150">
        <p className="text-label-s text-text-subtle">Система</p>
        <div className="flex flex-wrap gap-050">
          <Badge tone={meta?.telephony ? "success" : "warning"}>{meta?.telephony ? "Телефония подключена" : "Телефония не настроена"}</Badge>
          <Badge tone={meta?.gemini_key ? "success" : "warning"}>{meta?.gemini_key ? "Перевод работает" : "Нет GOOGLE_API_KEY"}</Badge>
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
