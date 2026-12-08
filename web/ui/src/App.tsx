import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { api, isActive, type Call, type Meta, type Mode } from "@/lib/api";
import { useCalls } from "@/lib/hooks";
import { cn } from "@/lib/utils";
import { CallList } from "./components/CallList";
import { CallView } from "./components/CallView";
import { NewCall, type Draft } from "./components/NewCall";
import { Settings } from "./components/Settings";
import { Logo, Sidebar, type Filter } from "./components/Sidebar";
import { Button } from "./components/ui/button";
import { TooltipProvider } from "./components/ui/tooltip";

function readId() {
  return new URLSearchParams(location.search).get("call");
}

export default function App() {
  const [meta, setMeta] = useState<Meta | null>(null);
  const { calls, reload } = useCalls();
  const [current, setCurrent] = useState<string | null>(readId);
  const [newOpen, setNewOpen] = useState(!readId());
  const [draft, setDraft] = useState<Draft | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [mode, setMode] = useState<Mode>("phone");
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => { api<Meta>("/api/meta").then(setMeta).catch(() => {}); }, []);
  useEffect(() => {
    const onPop = () => { const id = readId(); setCurrent(id); setNewOpen(!id); };
    addEventListener("popstate", onPop);
    return () => removeEventListener("popstate", onPop);
  }, []);

  const open = useCallback((id: string) => {
    setCurrent(id); setNewOpen(false); setSettingsOpen(false);
    history.pushState(null, "", `/?call=${id}`);
  }, []);
  const startNew = useCallback((d: Draft | null = null, m: Mode = "phone") => {
    setDraft(d); setMode(d?.mode ?? m); setNewOpen(true); setCurrent(null); setSettingsOpen(false);
    history.pushState(null, "", "/");
  }, []);

  const counts = useMemo(() => {
    const c = calls ?? [];
    return {
      all: c.length,
      live: c.filter((x) => isActive(x.status)).length,
      phone: c.filter((x) => x.mode === "phone").length,
      dialog: c.filter((x) => x.mode === "dialog").length,
    };
  }, [calls]);

  const repeat = (c: Call) =>
    startNew({ ...c.params, mode: c.mode, language: c.language });

  const openSettings = () => { setSettingsOpen(true); setNewOpen(false); setCurrent(null); history.pushState(null, "", "/"); };
  const detail = current !== null || newOpen || settingsOpen;

  return (
    <TooltipProvider delayDuration={300}>
      <div className="flex h-full flex-col gap-3 p-2 sm:p-3">
        <header className="flex items-center justify-between px-2 lg:hidden">
          <Logo />
          <Button size="sm" variant="outline" onClick={() => startNew()} className={cn(newOpen && "invisible")}><Plus className="size-4" /> Новый звонок</Button>
        </header>
        <div className="flex min-h-0 flex-1 gap-3">
          <Sidebar meta={meta} filter={filter} counts={counts} onFilter={setFilter} onNew={() => startNew()} newActive={newOpen && mode === "phone"} onSettings={openSettings} settingsActive={settingsOpen} />
          <main className="flex min-h-0 min-w-0 flex-1 overflow-hidden rounded-[var(--radius-panel)] bg-panel shadow-[var(--shadow-panel)]">
            <CallList
              calls={calls} filter={filter} current={current} onPick={open} onFilter={setFilter}
              onTest={() => startNew(null, "dialog")} testActive={newOpen && mode === "dialog"}
              className={cn(detail && "hidden md:flex")}
            />
            <div className={cn("min-h-0 min-w-0 flex-1", detail ? "flex" : "hidden md:flex")}>
              {settingsOpen ? (
                <Settings meta={meta} onBack={() => setSettingsOpen(false)} />
              ) : newOpen ? (
                <NewCall meta={meta} draft={draft} mode={mode} onTest={() => startNew(null, "dialog")} onStarted={(c) => { reload(); open(c.id); }} onBack={() => setNewOpen(false)} />
              ) : current ? (
                <CallView
                  key={current} id={current} meta={meta}
                  onBack={() => { setCurrent(null); history.pushState(null, "", "/"); }}
                  onRepeat={repeat}
                  onDeleted={() => { reload(); startNew(); }}
                />
              ) : null}
            </div>
          </main>
        </div>
      </div>
    </TooltipProvider>
  );
}
