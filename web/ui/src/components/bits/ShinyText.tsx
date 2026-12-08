// Adapted from React Bits "ShinyText" (reactbits.dev, MIT): a light sweep across muted text.
import { cn } from "@/lib/utils";

export function ShinyText({ text, className, base = "#686d77", shine = "#d6d9df" }: { text: string; className?: string; base?: string; shine?: string }) {
  return (
    <span
      className={cn("bg-clip-text text-transparent", className)}
      style={{
        backgroundImage: `linear-gradient(110deg, ${base} 35%, ${shine} 50%, ${base} 65%)`,
        backgroundSize: "200% 100%",
        WebkitBackgroundClip: "text",
        animation: "shine 1.8s linear infinite",
      }}
    >
      {text}
    </span>
  );
}
