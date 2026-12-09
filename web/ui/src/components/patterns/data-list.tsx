"use client";

import type { ReactNode } from "react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Pagination } from "@/components/ui/pagination";

// @iminovart/ui data-list

// Спека: ./data-list.pattern.md. Список записей в одном острове: Card → CardHeader → FilterBar →
// BulkActions → Table → DataListFooter. Здесь только две части, которых нет среди компонентов.

export type BulkActionsProps = {
  /** Сколько строк выбрано. 0 — полоса не рисуется (но объявление для скринридера остаётся). */
  count: number;
  /** Снять выделение со всех строк. */
  onClear: () => void;
  /** Действия над выбранными: Button secondary размера s; опасное («Удалить») — последним. */
  children: ReactNode;
  className?: string;
};

const countFormat = new Intl.NumberFormat("ru-RU");

/** Полоса действий над выбранными строками: вложенный блок на canvas прямо над таблицей. */
export function BulkActions({ count, onClear, children, className }: BulkActionsProps) {
  return (
    <>
      <p aria-live="polite" className="sr-only">
        {count > 0 ? `Выбрано: ${countFormat.format(count)}` : ""}
      </p>
      {count > 0 && (
        <div
          role="toolbar"
          aria-label="Действия с выбранными"
          className={cn(
            "flex animate-pop-in flex-wrap items-center gap-100 rounded-300 bg-canvas py-100 pr-100 pl-200",
            className,
          )}
        >
          <p className="text-label-m tabular-nums text-text">Выбрано: {countFormat.format(count)}</p>
          {/* На мобилке: «Выбрано» и «Снять выделение» в первой строке, действия — второй. */}
          <div className="order-last flex w-full flex-wrap items-center gap-100 bp-200:order-none bp-200:w-auto">
            {children}
          </div>
          <Button variant="ghost" size="s" onClick={onClear} className="ml-auto">
            Снять выделение
          </Button>
        </div>
      )}
    </>
  );
}

type FooterModeProps =
  | { onPageChange: (page: number) => void; getHref?: never }
  | { getHref: (page: number) => string; onPageChange?: (page: number) => void };

export type DataListFooterProps = FooterModeProps & {
  /** Текущая страница, с 1. */
  page: number;
  /** Строк на странице. */
  pageSize: number;
  /** Сколько записей всего (с учётом фильтров). */
  total: number;
  /** Подпись навигации, если списков на экране несколько: «Страницы заказов». */
  label?: string;
  className?: string;
};

/** Низ списка: «21–40 из 248» слева, страницы справа; на мобилке — друг под другом по центру. */
export function DataListFooter({ page, pageSize, total, label, className, ...mode }: DataListFooterProps) {
  if (total === 0) return null;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(Math.max(1, page), pageCount);
  const from = (current - 1) * pageSize + 1;
  const to = Math.min(current * pageSize, total);
  return (
    <div className={cn("flex flex-col items-center gap-150 bp-200:flex-row bp-200:justify-between", className)}>
      <p className="text-body-s tabular-nums text-text-muted">
        {countFormat.format(from)}–{countFormat.format(to)} из {countFormat.format(total)}
      </p>
      <Pagination page={current} pageCount={pageCount} label={label} {...mode} />
    </div>
  );
}
