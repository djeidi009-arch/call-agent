import { Label } from "./ui/label";
import { cn } from "@/lib/utils";

/** Table-style form row (label column = --label-w, the width of the longest label in that form, + 16px gap): label on the left on wide containers, above the control on narrow ones.
 *  The label keeps the baseline of the control's first line and never re-centres. */
export function Row({ label, htmlFor, labelId, top = "@2xl:pt-[12px]", note, error, errorId, children }: {
  label: string; htmlFor?: string; labelId?: string; top?: string; note?: React.ReactNode;
  error?: string | null; errorId?: string; children: React.ReactNode;
}) {

  return (
    <div className="grid gap-1.5 @2xl:grid-cols-[var(--label-w,113px)_minmax(0,1fr)] @2xl:gap-x-4">
      {label ? (
        htmlFor
          ? <Label htmlFor={htmlFor} id={labelId} className={cn("block text-[14px] leading-5 font-normal text-ink @2xl:whitespace-nowrap", top)}>{label}</Label>
          : <span id={labelId} className={cn("text-[14px] leading-5 text-ink @2xl:whitespace-nowrap", top)}>{label}</span>
      ) : <span className="hidden @2xl:block" />}
      <div className="grid min-w-0 content-start gap-1.5">
        {children}
        {note && <p className="flex items-start gap-1.5 text-[13px] leading-snug text-muted">{note}</p>}
        {error && <p id={errorId} role="alert" className="text-[13px] font-medium text-danger">{error}</p>}
      </div>
    </div>
  );
}

