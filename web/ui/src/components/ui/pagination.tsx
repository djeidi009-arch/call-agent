"use client";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRef, type ReactNode } from "react";

import { useSlidingIndicator } from "@/lib/use-sliding-indicator";
import { cn } from "@/lib/utils";

// @iminovart/ui pagination

// Спека: ./pagination.component.md. Один компонент вместо набора частей shadcn: страницы
// и многоточия считает сам, экран передаёт только номер страницы и их число.

export type PageItem = number | "ellipsis-start" | "ellipsis-end";

/**
 * Какие кнопки показать: первая, последняя, текущая и по одной соседней; пропуски — многоточием.
 * До 7 страниц — все. Число кнопок постоянное (7), поэтому ряд не прыгает при переходах.
 */
export function pageItems(page: number, pageCount: number): PageItem[] {
  if (pageCount <= 7) return Array.from({ length: pageCount }, (_, i) => i + 1);
  if (page <= 4) return [1, 2, 3, 4, 5, "ellipsis-end", pageCount];
  if (page >= pageCount - 3) return [1, "ellipsis-start", pageCount - 4, pageCount - 3, pageCount - 2, pageCount - 1, pageCount];
  return [1, "ellipsis-start", page - 1, page, page + 1, "ellipsis-end", pageCount];
}

type ModeProps =
  | {
      /** Переход без смены адреса: таблица в админке. */
      onPageChange: (page: number) => void;
      getHref?: never;
    }
  | {
      /** Страницы — ссылки (каталог магазина): адрес страницы для поисковиков и «Назад» в браузере. */
      getHref: (page: number) => string;
      onPageChange?: (page: number) => void;
    };

export type PaginationProps = ModeProps & {
  /** Текущая страница, с 1. */
  page: number;
  /** Сколько всего страниц. 1 и меньше — пагинация не рисуется. */
  pageCount: number;
  /** Подпись навигации для скринридера, если на экране их несколько: «Страницы заказов». */
  label?: string;
  className?: string;
};

const itemBase = [
  "relative inline-flex h-500 min-w-500 shrink-0 items-center justify-center rounded-200 px-100 text-label-m tabular-nums",
  "transition-colors duration-200 ease-100",
].join(" ");

const pageClasses = cn(
  itemBase,
  "cursor-pointer text-text-muted hover:bg-hover hover:text-text",
  "relative aria-[current=page]:bg-canvas aria-[current=page]:font-600 aria-[current=page]:text-text",
  // Плашка текущей страницы переезжает (#15): пока она измерена, фон рисует она, а не номер.
  "group-data-indicator/pages:aria-[current=page]:bg-transparent",
);

const arrowClasses = cn(
  itemBase,
  "cursor-pointer gap-050 text-text hover:bg-hover",
  "aria-disabled:cursor-not-allowed aria-disabled:opacity-40 aria-disabled:hover:bg-transparent",
);

function PageControl({
  page,
  href,
  onPageChange,
  disabled,
  current,
  className,
  label,
  children,
}: {
  page: number;
  href?: string;
  onPageChange?: (page: number) => void;
  disabled?: boolean;
  current?: boolean;
  className: string;
  label: string;
  children: ReactNode;
}) {
  const common = {
    className,
    "aria-label": label,
    "aria-current": current ? ("page" as const) : undefined,
  };
  if (href !== undefined && !disabled) {
    return (
      <a {...common} href={href} onClick={onPageChange ? () => onPageChange(page) : undefined}>
        {children}
      </a>
    );
  }
  if (href !== undefined) {
    // Ссылки «назад» с первой страницы нет: элемент остаётся на месте, чтобы ряд не прыгал.
    return (
      <span {...common} aria-disabled="true" role="link">
        {children}
      </span>
    );
  }
  return (
    <button
      {...common}
      type="button"
      aria-disabled={disabled || undefined}
      onClick={disabled || current ? undefined : () => onPageChange?.(page)}
    >
      {children}
    </button>
  );
}

/**
 * Навигация по страницам: «назад», номера с многоточиями, «вперёд».
 * На мобилке (до bp-100) вместо номеров — «3 из 12», стрелки остаются.
 */
export function Pagination({ page, pageCount, onPageChange, getHref, label = "Страницы", className }: PaginationProps) {
  const current = Math.min(Math.max(1, page), Math.max(1, pageCount));
  const href = (p: number) => getHref?.(p);
  // Хуки — до раннего выхода: страниц бывает то одна, то больше (сняли фильтр), порядок хуков не должен меняться (#33).
  const indicator = useSlidingIndicator<HTMLUListElement>('[aria-current="page"]');
  // Номер «3 из 12» прокручивается в сторону листания (#15).
  const previous = useRef(current);
  const direction = current >= previous.current ? "up" : "down";
  previous.current = current;
  if (pageCount <= 1) return null;
  return (
    <nav aria-label={label} className={cn("flex items-center justify-center gap-050", className)}>
      <PageControl
        page={current - 1}
        href={href(current - 1)}
        onPageChange={onPageChange}
        disabled={current === 1}
        className={arrowClasses}
        label="Предыдущая страница"
      >
        <ChevronLeft aria-hidden="true" className="size-250" />
      </PageControl>

      <ul
        ref={indicator.ref}
        data-indicator={indicator.visible || undefined}
        style={{
          "--indicator-x": indicator.box.x,
          "--indicator-y": indicator.box.y,
          "--indicator-w": indicator.box.w,
          "--indicator-h": indicator.box.h,
        }}
        className="group/pages relative hidden items-center gap-050 bp-100:flex"
      >
        {indicator.visible ? <li aria-hidden="true" className="indicator rounded-200 bg-canvas" /> : null}
        {pageItems(current, pageCount).map((item) =>
          typeof item === "number" ? (
            <li key={item}>
              <PageControl
                page={item}
                href={href(item)}
                onPageChange={onPageChange}
                current={item === current}
                className={pageClasses}
                label={`Страница ${item}`}
              >
                {item}
              </PageControl>
            </li>
          ) : (
            <li key={item} aria-hidden="true" className="inline-flex h-500 min-w-500 items-center justify-center text-label-m text-text-subtle">
              …
            </li>
          ),
        )}
      </ul>
      <p className="px-100 text-label-m tabular-nums text-text-muted bp-100:hidden">
        <span className="inline-flex overflow-hidden align-bottom">
          <span key={current} className={cn("text-text", direction === "up" ? "animate-roll-in-up" : "animate-roll-in-down")}>
            {current}
          </span>
        </span>{" "}
        из {pageCount}
      </p>

      <PageControl
        page={current + 1}
        href={href(current + 1)}
        onPageChange={onPageChange}
        disabled={current === pageCount}
        className={arrowClasses}
        label="Следующая страница"
      >
        <ChevronRight aria-hidden="true" className="size-250" />
      </PageControl>
    </nav>
  );
}
