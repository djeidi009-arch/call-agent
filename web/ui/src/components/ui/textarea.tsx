import * as React from "react"
import { cn } from "@/lib/utils"

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "flex min-h-[88px] w-full resize-y rounded-xl border border-line-strong bg-panel px-3.5 py-3 text-[14px] leading-relaxed text-ink transition-[border-color,box-shadow] duration-200 outline-none placeholder:text-faint hover:border-faint/50 focus-visible:border-brand focus-visible:ring-4 focus-visible:ring-brand/12 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-danger aria-invalid:focus-visible:ring-danger/12",
        className
      )}
      {...props}
    />
  )
}

export { Textarea }
