import { useCallback, useEffect, useMemo, useState } from "react";
import { api, isActive, type Call, type Meta, type Mode } from "@/lib/api";
import { useCalls } from "@/lib/hooks";
import { cn } from "@/lib/utils";
import { AppSidebar, type Filter } from "./components/AppSidebar";
import { CallList } from "./components/CallList";
import { CallView } from "./components/CallView";
import { NewCall, type Draft } from "./components/NewCall";
import { Settings } from "./components/Settings";
import { SidebarProvider } from "./components/ui/sidebar";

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
    const onPop = () => { const id = readId(); setCurrent(id); setNewOpen(!id); setSettingsOpen(false); };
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
  const openSettings = () => { setSettingsOpen(true); setNewOpen(false); setCurrent(null); history.pushState(null, "", "/"); };
  const closeDetail = () => { setCurrent(null); setNewOpen(false); setSettingsOpen(false); history.pushState(null, "", "/"); };

  const counts = useMemo(() => {
    const c = calls ?? [];
    return {
      all: c.length,
      live: c.filter((x) => isActive(x.status)).length,
      phone: c.filter((x) => x.mode === "phone").length,
      dialog: c.filter((x) => x.mode === "dialog").length,
    };
  }, [calls]);

  const repeat = (c: Call) => startNew({ ...c.params, mode: c.mode, language: c.language });
  const detail = current !== null || newOpen || settingsOpen;

  return (
    <SidebarProvider>
      <a
        href="#main"
        className="sr-only rounded-200 bg-primary px-200 py-150 text-label-m text-on-primary focus:not-sr-only focus:absolute focus:top-150 focus:left-150"
      >
        Перейти к содержимому
      </a>
      <div className="h-dvh bg-wash p-200">
        {/* One white surface; blocks are separated by hairlines, not by separate cards. */}
        <div className="flex h-full min-w-0 overflow-hidden rounded-400 bg-island shadow-100">
          <AppSidebar
            meta={meta} filter={filter} counts={counts}
            onFilter={(f) => { setFilter(f); setSettingsOpen(false); }}
            onNew={() => startNew()} onSettings={openSettings} settingsActive={settingsOpen}
          />
          <CallList
            calls={calls} filter={filter} current={current} onPick={open}
            onTest={() => startNew(null, "dialog")} testActive={newOpen && mode === "dialog"}
            className={cn("w-full bp-200:w-overlay-200", detail && "hidden bp-200:flex")}
          />
          <main id="main" tabIndex={-1} className={cn("min-h-0 min-w-0 flex-1 flex-col outline-none", detail ? "flex" : "hidden bp-200:flex")}>
            {settingsOpen ? (
              <Settings meta={meta} onBack={closeDetail} />
            ) : newOpen ? (
              <NewCall meta={meta} draft={draft} mode={mode} onTest={() => startNew(null, "dialog")} onStarted={(c) => { reload(); open(c.id); }} onBack={closeDetail} />
            ) : current ? (
              <CallView key={current} id={current} meta={meta} onBack={closeDetail} onRepeat={repeat} onDeleted={() => { reload(); startNew(); }} />
            ) : null}
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
}
