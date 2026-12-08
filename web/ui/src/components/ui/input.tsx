import * as React from "react"
import { cn } from "@/lib/utils"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "h-11 w-full min-w-0 rounded-xl border border-line-strong bg-panel px-3.5 text-[14px] text-ink transition-[border-color,box-shadow] duration-200 outline-none placeholder:text-faint hover:border-faint/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50",
        "focus-visible:border-brand focus-visible:ring-4 focus-visible:ring-brand/12",
        "aria-invalid:border-danger aria-invalid:focus-visible:ring-danger/12",
        className
      )}
      {...props}
    />
  )
}

export { Input }
