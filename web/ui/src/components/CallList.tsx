import { useMemo, useState } from "react";
import { Plus, Search } from "lucide-react";
import { LANG, type CallSummary } from "@/lib/api";
import { fmtWhen } from "@/lib/format";
import { placeIcon, placeInitial } from "@/lib/place-icon";
import { cn } from "@/lib/utils";
import type { Filter } from "./AppSidebar";
import { StatusBadge } from "./StatusBadge";
import { Card, CardAction, CardHeader, CardTitle } from "./ui/card";
import { EmptyState } from "./ui/empty-state";
import { IconButton } from "./ui/icon-button";
import { Input } from "./ui/input";
import { Skeleton, SkeletonGroup } from "./ui/skeleton";
import { SidebarTrigger } from "./ui/sidebar";

/** Round mark as tall as the two text lines beside it: an icon for the kind of place, else its first letter. */
function PlaceMark({ title }: { title: string }) {
  const Icon = placeIcon(title);
  return (
    <span aria-hidden="true" className="inline-flex aspect-square h-full min-h-500 shrink-0 items-center justify-center self-stretch rounded-full bg-accent-subtle text-accent-text">
      {Icon ? <Icon className="size-250" /> : <span className="text-label-m">{placeInitial(title)}</span>}
    </span>
  );
}

export function CallList({
  calls, filter, current, onPick, onTest, testActive, className,
}: {
  calls: CallSummary[] | null;
  filter: Filter;
  current: string | null;
  onPick: (id: string) => void;
  onTest: () => void;
  testActive: boolean;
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
  const title = "Звонки";

  return (
    <Card aria-label="История звонков" className={cn("min-h-0 shrink-0 gap-200 rounded-none border-r border-divider bg-transparent p-200 bp-200:p-200", className)}>
      <CardHeader className="flex-nowrap">
        <div className="flex min-w-0 items-center gap-100">
          <SidebarTrigger className="bp-200:hidden" />
          <CardTitle as="h2" className="truncate">{title}</CardTitle>
        </div>
        {filter === "dialog" && (
          <CardAction>
            <IconButton label="Новый тестовый диалог" icon={<Plus />} variant="ghost" size="s" aria-pressed={testActive} onClick={onTest} />
          </CardAction>
        )}
      </CardHeader>
      <Input type="search" size="s" iconStart={<Search />} aria-label="Поиск по звонкам" placeholder="Поиск по звонкам" value={q} onChange={(e) => setQ(e.target.value)} clearable />

      <ul className="-mx-100 flex min-h-0 flex-1 flex-col overflow-y-auto px-100">
        {calls === null && (
          <li>
            <SkeletonGroup label="Загружаю звонки">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="flex items-center gap-150 p-150">
                  <Skeleton shape="circle" className="size-350" />
                  <div className="flex flex-1 flex-col gap-100"><Skeleton className="w-3/4" /><Skeleton className="w-1/2" /></div>
                </div>
              ))}
            </SkeletonGroup>
          </li>
        )}
        {calls !== null && shown.length === 0 && (
          <li>
            <EmptyState
              size="s"
              title={calls.length === 0 ? "Звонков пока нет" : "Ничего не нашлось"}
              description={calls.length === 0 ? "Нажмите «Новый звонок», и агент позвонит за вас." : "Под этот фильтр и поиск звонков нет."}
            />
          </li>
        )}
        {shown.map((c) => {
          const active = c.id === current;
          return (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => onPick(c.id)}
                aria-current={active ? "true" : undefined}
                className={cn(
                  "flex w-full cursor-pointer items-stretch gap-200 rounded-300 p-100 text-left transition-colors duration-200 ease-100",
                  active ? "bg-selected-mesh" : "hover:bg-hover",
                )}
              >
                <PlaceMark title={c.title} />
                <span className="flex min-w-0 flex-1 flex-col gap-050">
                  <span className="flex min-w-0 items-baseline gap-100">
                    <span className="min-w-0 flex-1 truncate text-label-m text-text">{c.title}</span>
                    <span className="shrink-0 text-caption tabular-nums text-text-subtle">{fmtWhen(c.created_at)}</span>
                  </span>
                  <span className="flex min-w-0 items-center gap-100">
                    {c.status !== "ended" && <StatusBadge status={c.status} />}
                    <span className="truncate text-body-s text-text-muted">
                      {c.mode === "dialog" ? "Тест" : "Звонок"} · {LANG[c.language] ?? c.language}
                    </span>
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
