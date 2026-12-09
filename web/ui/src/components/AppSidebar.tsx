import type { MouseEvent, ReactNode } from "react";
import { Bot, Moon, PhoneCall, PhoneOutgoing, Plus, Radio, SlidersHorizontal, Sun } from "lucide-react";
import type { Meta } from "@/lib/api";
import { CountUp } from "./CountUp";
import { Badge, Counter } from "./ui/badge";
import { useTheme } from "@/lib/theme";
import { Button } from "./ui/button";
import { IconButton } from "./ui/icon-button";
import { Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarHeader, SidebarItem } from "./ui/sidebar";

export type Filter = "all" | "live" | "phone" | "dialog";

export const FILTERS: { id: Filter; label: string; icon: ReactNode }[] = [
  { id: "all", label: "Все звонки", icon: <PhoneCall /> },
  { id: "live", label: "Идут сейчас", icon: <Radio /> },
  { id: "phone", label: "Реальные", icon: <PhoneOutgoing /> },
  { id: "dialog", label: "Тестовые", icon: <Bot /> },
];

export function Logo() {
  return (
    <div className="flex items-center gap-150">
      <span aria-hidden="true" className="inline-flex size-400 items-center justify-center rounded-200 bg-cta text-label-m font-600 text-on-primary">
        T
      </span>
      <span className="text-title-m text-text">Troubleshooter</span>
    </div>
  );
}

/** Same-page navigation: keep the link for middle-click, switch state on a plain click. */
const go = (fn: () => void) => (e: MouseEvent) => { e.preventDefault(); fn(); };

/**
 * Current section without SidebarItem's trailing dot: the dot sat after the counter and pushed it
 * out of the counters' column. The sliding background still follows aria-current.
 */
const current = (on: boolean) => (on ? { "aria-current": "page" as const, className: "text-text" } : {});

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
  const [theme, setTheme] = useTheme();
  return (
    <Sidebar label="Troubleshooter">
      <SidebarHeader className="justify-between">
        <Logo />
        <IconButton
          label={theme === "dark" ? "Светлая тема" : "Тёмная тема"} variant="ghost" size="s"
          icon={theme === "dark" ? <Sun /> : <Moon />} onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
        />
      </SidebarHeader>
      <Button variant="secondary" iconStart={<Plus />} onClick={onNew} className="border-field w-full rounded-full bg-island">Новый звонок</Button>
      <SidebarContent>
        <SidebarGroup title="Звонки">
          {FILTERS.map((f) => (
            <SidebarItem
              key={f.id}
              href={`/?filter=${f.id}`}
              icon={f.icon}
              {...current(!settingsActive && filter === f.id)}
              onClick={go(() => onFilter(f.id))}
              badge={
                f.id === "live"
                  ? <Counter value={counts.live} label="идут сейчас" className="-mr-050" />
                  : counts[f.id] > 0 ? <span className="-mr-050 inline-flex h-250 min-w-250 items-center justify-center text-label-s tabular-nums text-text-subtle"><CountUp value={counts[f.id]} /></span> : null
              }
            >
              {f.label}
            </SidebarItem>
          ))}
        </SidebarGroup>
        <SidebarGroup title="Настройки">
          <SidebarItem href="/?settings" icon={<SlidersHorizontal />} {...current(settingsActive)} onClick={go(onSettings)}>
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
