// Adapted from React Bits "BlurText" (reactbits.dev, MIT): words arrive one by one out of a blur.
import { motion, useReducedMotion } from "motion/react";

export function BlurText({ text, className, animate = true }: { text: string; className?: string; animate?: boolean }) {
  const reduce = useReducedMotion();
  if (!animate || reduce) return <span className={className}>{text}</span>;
  const words = text.split(" ");
  return (
    <span className={className}>
      {words.map((w, i) => (
        <motion.span
          key={i}
          className="inline-block will-change-[filter,opacity,transform]"
          initial={{ filter: "blur(8px)", opacity: 0, y: 4 }}
          animate={{ filter: "blur(0px)", opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: Math.min(i * 0.035, 0.9), ease: [0.16, 1, 0.3, 1] }}
        >
          {w}
          {i < words.length - 1 ? " " : ""}
        </motion.span>
      ))}
    </span>
  );
}
