import type { Status } from "@/lib/api";
import { fmtClock } from "@/lib/format";
import { cn } from "@/lib/utils";

const LABEL: Record<Status, string> = {
  starting: "Подключаю",
  dialing: "Набираю номер",
  live: "Идёт звонок",
  ended: "Завершён",
  failed: "Не удался",
};

export function StatusPill({ status, seconds, className }: { status: Status; seconds?: number; className?: string }) {
  const live = status === "live";
  const pending = status === "starting" || status === "dialing";
  return (
    <span
      className={cn(
        "inline-flex h-8 items-center gap-2 rounded-full px-3 text-[13px] font-semibold",
        live && "bg-brand-soft text-brand-ink",
        pending && "bg-warn-soft text-warn",
        status === "ended" && "bg-canvas text-muted",
        status === "failed" && "bg-danger-soft text-danger",
        className,
      )}
    >
      {live && (
        <span className="flex h-3.5 items-center gap-[2px]" aria-hidden="true">
          {[0, 0.18, 0.36].map((d) => (
            <span key={d} className="h-3.5 w-[3px] origin-center rounded-full bg-brand" style={{ animation: `livebar 0.9s ${d}s ease-in-out infinite` }} />
          ))}
        </span>
      )}
      {pending && <span className="size-2 animate-pulse rounded-full bg-warn" aria-hidden="true" />}
      {LABEL[status]}
      {seconds != null && (live || status === "ended") && <span className="tabular opacity-80">{fmtClock(seconds)}</span>}
    </span>
  );
}

export function StatusDot({ status }: { status: Status }) {
  if (status === "live") return <span className="size-2 rounded-full bg-brand ring-4 ring-brand/15" aria-label="идёт" />;
  if (status === "starting" || status === "dialing") return <span className="size-2 rounded-full bg-warn" aria-label="набор" />;
  if (status === "failed") return <span className="size-2 rounded-full bg-danger" aria-label="ошибка" />;
  return null;
}
