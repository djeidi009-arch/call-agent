import * as React from "react";
import { cn } from "@/lib/utils";

export const fieldClass =
  "w-full rounded-xl border border-line-strong bg-panel px-3.5 text-[14px] text-ink placeholder:text-faint transition-[border-color,box-shadow] duration-200 hover:border-faint/50 focus-visible:outline-none focus-visible:border-brand focus-visible:ring-4 focus-visible:ring-brand/12 aria-[invalid=true]:border-danger aria-[invalid=true]:focus-visible:ring-danger/12 disabled:opacity-50";

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => <input ref={ref} className={cn(fieldClass, "h-11", className)} {...props} />,
);
Input.displayName = "Input";

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => (
    <textarea ref={ref} className={cn(fieldClass, "min-h-[88px] resize-y py-3 leading-relaxed", className)} {...props} />
  ),
);
Textarea.displayName = "Textarea";

export const NativeSelect = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, children, ...props }, ref) => (
    <div className="relative">
      <select ref={ref} className={cn(fieldClass, "h-11 appearance-none pr-9", className)} {...props}>
        {children}
      </select>
      <svg className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
    </div>
  ),
);
NativeSelect.displayName = "NativeSelect";

export function Field({ label, hint, note, error, errorId, children, className }: {
  label: string; hint?: string; note?: React.ReactNode; error?: string | null; errorId?: string; children: React.ReactNode; className?: string;
}) {
  return (
    <label className={cn("grid content-start gap-1.5", className)}>
      <span className="text-[13px] font-semibold text-ink">
        {label}
        {hint && <span className="ml-1.5 font-medium text-muted">{hint}</span>}
      </span>
      {note && <span className="-mt-0.5 flex items-center gap-1.5 text-[13px] text-muted">{note}</span>}
      {children}
      {error && <span id={errorId} role="alert" className="text-[13px] font-medium text-danger">{error}</span>}
    </label>
  );
}
