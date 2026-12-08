import { initials, tintFor } from "@/lib/format";
import { cn } from "@/lib/utils";

export function Avatar({ name, size = 40, className }: { name: string; size?: number; className?: string }) {
  const [bg, fg] = tintFor(name);
  return (
    <span
      aria-hidden="true"
      className={cn("inline-flex shrink-0 items-center justify-center rounded-full font-bold", className)}
      style={{ width: size, height: size, background: bg, color: fg, fontSize: Math.round(size * 0.36) }}
    >
      {initials(name)}
    </span>
  );
}

export function AgentAvatar({ size = 32 }: { size?: number }) {
  return (
    <span aria-hidden="true" className="inline-flex shrink-0 items-center justify-center rounded-full bg-brand text-white" style={{ width: size, height: size }}>
      <svg width={size * 0.5} height={size * 0.5} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 13a7 7 0 0 1 14 0" /><path d="M5 13v3a2 2 0 0 0 2 2h1v-6H7" /><path d="M19 13v3a2 2 0 0 1-2 2h-1v-6h1" /><path d="M16 18v1a2 2 0 0 1-2 2h-2" />
      </svg>
    </span>
  );
}
