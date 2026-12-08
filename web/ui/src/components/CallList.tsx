import { Plus, Search } from "lucide-react";
import { Button } from "./ui/button";
import { Tip } from "./ui/tooltip";
import { useMemo, useState } from "react";
import { LANG, type CallSummary } from "@/lib/api";
import { fmtWhen } from "@/lib/format";
import { Skeleton } from "./ui/skeleton";
import { cn } from "@/lib/utils";
import { Avatar } from "./Avatar";
import { FILTERS, type Filter } from "./Sidebar";
import { StatusDot } from "./StatusPill";

export function CallList({
  calls, filter, current, onPick, onFilter, onTest, testActive, className,
}: {
  onTest: () => void;
  testActive: boolean;
  calls: CallSummary[] | null;
  filter: Filter;
  current: string | null;
  onPick: (id: string) => void;
  onFilter: (f: Filter) => void;
  className?: string;
}) {
  const [q, setQ] = useState("");
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (calls ?? []).filter((c) => {
      if (filter === "live" && !["starting", "dialing", "live"].includes(c.status)) return false;
      if (filter === "phone" && c.mode !== "phone") return false;
      if (filter === "dialog" && c.mode !== "dialog") return false;
      return !s || c.title.toLowerCase().includes(s);
    });
  }, [calls, filter, q]);
  const title = FILTERS.find((f) => f.id === filter)!.label;

  return (
    <section aria-label="История звонков" className={cn("flex min-h-0 w-full flex-col border-line md:w-[300px] md:shrink-0 md:border-r", className)}>
      <div className="grid gap-3 px-4 pb-3 pt-4">
        <div className="flex items-center justify-between">
          <h2 className="truncate text-[17px] font-bold tracking-[-0.01em]">{title}</h2>
          {filter === "dialog" && (
            <Tip label="Новый тестовый диалог">
              <Button size="icon-sm" variant="outline" onClick={onTest} aria-label="Новый тестовый диалог" aria-pressed={testActive} className={cn("ml-auto max-lg:mr-2", testActive && "bg-canvas")}>
                <Plus className="size-4" />
              </Button>
            </Tip>
          )}
          <select
            aria-label="Показать"
            value={filter}
            onChange={(e) => onFilter(e.target.value as Filter)}
            className="h-8 rounded-lg bg-canvas px-2 text-[13px] font-semibold text-muted lg:hidden"
          >
            {FILTERS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
          </select>
        </div>
        <label className="relative block">
          <span className="sr-only">Поиск по звонкам</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" strokeWidth={1.75} />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Найти звонок"
            className="h-10 w-full rounded-xl bg-canvas pl-9 pr-3 text-[14px] placeholder:text-faint focus-visible:bg-panel focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30"
          />
        </label>
      </div>

      <ul className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {calls === null &&
          Array.from({ length: 5 }).map((_, i) => (
            <li key={i} className="flex gap-3 rounded-2xl px-3 py-3">
              <Skeleton className="size-10 rounded-full" />
              <span className="grid flex-1 gap-2 py-1"><Skeleton className="h-3 w-3/4" /><Skeleton className="h-3 w-1/2" /></span>
            </li>
          ))}
        {calls !== null && shown.length === 0 && (
          <li className="px-4 py-10 text-center text-[13px] leading-relaxed text-muted">
            {calls.length === 0 ? "Звонков пока нет. Нажмите «Новый звонок», и агент позвонит за вас." : "Под этот фильтр ничего не подходит."}
          </li>
        )}
        {shown.map((c) => {
          const active = c.id === current;
          return (
            <li key={c.id}>
              <button
                onClick={() => onPick(c.id)}
                aria-current={active ? "true" : undefined}
                className={cn(
                  "group flex w-full gap-3 rounded-2xl px-3 py-3 text-left transition-colors duration-200",
                  active ? "bg-brand-tint ring-1 ring-brand-line" : "hover:bg-canvas",
                )}
              >
                <Avatar name={c.title} size={40} />
                <span className="grid min-w-0 flex-1 gap-0.5">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="min-w-0 truncate font-semibold">{c.title}</span>
                    <span className="ml-auto shrink-0 text-[12px] text-faint tabular">{fmtWhen(c.created_at)}</span>
                  </span>
                  <span className="flex items-center gap-2 text-[13px] text-muted">
                    <StatusDot status={c.status} />
                    <span className={cn("truncate", c.status === "failed" && "text-danger")}>
                      {c.status === "failed" ? "Звонок не удался" : `${c.mode === "dialog" ? "Тестовый диалог" : "Звонок"} · ${LANG[c.language] ?? c.language}`}
                    </span>
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
