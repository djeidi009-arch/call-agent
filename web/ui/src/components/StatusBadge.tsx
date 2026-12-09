import type { Status } from "@/lib/api";
import { Badge, type BadgeTone } from "./ui/badge";

const LABEL: Record<Status, string> = {
  starting: "Подключаю",
  dialing: "Набираю номер",
  live: "Идёт звонок",
  ended: "Завершён",
  failed: "Не удался",
};

const TONE: Record<Status, BadgeTone> = {
  starting: "warning",
  dialing: "warning",
  live: "success",
  ended: "neutral",
  failed: "error",
};

/** Call status as a pastel badge: the only place colour marks a state. */
export function StatusBadge({ status, className }: { status: Status; className?: string }) {
  return <Badge tone={TONE[status]} className={className}>{LABEL[status]}</Badge>;
}
