"use client";

import * as AvatarPrimitive from "@radix-ui/react-avatar";
import { cva } from "class-variance-authority";

import { cn } from "@/lib/utils";
import { Tooltip } from "@/components/ui/tooltip";

// @iminovart/ui avatar

// Спека: ./avatar.component.md. Круг: фото, а пока оно не загрузилось или его нет — инициалы на sunken.

export const avatarVariants = cva(
  "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-sunken text-text-muted select-none",
  {
    variants: {
      size: {
        s: "size-350 text-label-s",
        m: "size-450 text-label-m",
        // У title-m высота строки дробная (22,4px): в круге она равна его размеру, чтобы инициалы не съезжали.
        l: "size-600 text-title-m leading-600",
      },
    },
    defaultVariants: { size: "m" },
  },
);

/** Инициалы: первые буквы двух первых слов. «Анна Смирнова» → «АС», «ООО Ромашка» → «ОР». */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.slice(0, 2).map((w) => Array.from(w)[0] ?? "");
  return letters.join("").toLocaleUpperCase("ru-RU");
}

export type AvatarProps = {
  /** Имя человека или компании. Обязательно: из него alt фото и инициалы. */
  name: string;
  /** Ссылка на фото. Нет фото или не загрузилось — инициалы. */
  src?: string;
  /** s (28) — в строке таблицы и списке; m (36) — шапка, меню пользователя; l (48) — профиль, карточка клиента. */
  size?: "s" | "m" | "l";
  /** true — имя уже написано рядом текстом: аватар скрыт от скринридера, чтобы имя не читалось дважды. */
  decorative?: boolean;
  /**
   * Имя всплывает над аватаром с лёгким наклоном, аватар приподнимается (#15).
   * Для стопки аватаров участников, где имён рядом нет.
   */
  showName?: boolean;
  className?: string;
};

export function Avatar({ name, src, size = "m", decorative = false, showName = false, className }: AvatarProps) {
  const avatar = (
    <AvatarPrimitive.Root
      tabIndex={showName && !decorative ? 0 : undefined}
      className={cn(avatarVariants({ size }), showName && "transition-transform duration-200 ease-100 hover:-translate-y-050", className)}
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : name}
      aria-hidden={decorative || undefined}
    >
      {src && <AvatarPrimitive.Image src={src} alt="" className="size-full object-cover" />}
      <AvatarPrimitive.Fallback aria-hidden="true">{initials(name)}</AvatarPrimitive.Fallback>
    </AvatarPrimitive.Root>
  );
  return showName ? (
    <Tooltip content={name} delayDuration={0} className="animate-tilt-in">
      {avatar}
    </Tooltip>
  ) : (
    avatar
  );
}
