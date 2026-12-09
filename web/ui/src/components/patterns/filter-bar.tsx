"use client";

import { Search, SlidersHorizontal } from "lucide-react";
import { useState, type ReactNode } from "react";

import { cn } from "@/lib/utils";
import { Counter } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";

// @iminovart/ui filter-bar

// Спека: ./filter-bar.pattern.md. Поиск и фильтры над списком данных, внутри того же острова.
// С bp-200 всё в одну строку; на мобилке остаётся поиск и кнопка «Фильтры», сами фильтры —
// в Sheet снизу. Фильтры применяются сразу, «Показать» в Sheet только закрывает его.

export type FilterBarSearch = {
  value: string;
  onChange: (value: string) => void;
  /** Подпись поля для скринридера: «Поиск по заказам». */
  label: string;
  /** Что можно искать: «Номер, клиент или email». */
  placeholder?: string;
};

export type FilterBarProps = {
  search?: FilterBarSearch;
  /** Фильтры: Select размера s, у каждого aria-label. Порядок — от частых к редким, не больше 3–4. */
  children?: ReactNode;
  /** Сколько фильтров отличается от «все». Больше 0 — видна кнопка «Сбросить», счётчик на «Фильтры». */
  activeCount?: number;
  /** Сбросить фильтры и поиск. */
  onReset?: () => void;
  /** Действия над списком справа: «Экспорт» (secondary, размер s). Не главное действие экрана — оно в PageHeader. */
  actions?: ReactNode;
  className?: string;
};

export function FilterBar({ search, children, activeCount = 0, onReset, actions, className }: FilterBarProps) {
  const [open, setOpen] = useState(false);
  const canReset = activeCount > 0 && onReset !== undefined;
  const reset = canReset && (
    <Button variant="ghost" size="s" onClick={onReset}>
      Сбросить
    </Button>
  );

  return (
    <div role="search" className={cn("flex flex-wrap items-center gap-100", className)}>
      {search && (
        <Input
          type="search"
          size="s"
          clearable
          iconStart={<Search />}
          aria-label={search.label}
          placeholder={search.placeholder ?? "Поиск"}
          value={search.value}
          onChange={(e) => search.onChange(e.target.value)}
          className="min-w-0 flex-1 bp-200:w-overlay-100 bp-200:flex-none"
        />
      )}

      {children && (
        <>
          {/* Desktop: фильтры в строку, одинаковой ширины. */}
          <div className="hidden flex-wrap items-center gap-100 bp-200:flex *:w-overlay-100">{children}</div>
          {/* Мобилка: одна кнопка вместо ряда полей. */}
          <Button
            variant="secondary"
            size="s"
            iconStart={<SlidersHorizontal />}
            aria-haspopup="dialog"
            aria-expanded={open}
            onClick={() => setOpen(true)}
            className="bp-200:hidden"
          >
            Фильтры
            {activeCount > 0 && <Counter value={activeCount} label="включено" />}
          </Button>
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetContent side="bottom" aria-describedby={undefined}>
              <SheetHeader>
                <SheetTitle>Фильтры</SheetTitle>
              </SheetHeader>
              <div className="flex flex-col gap-150 *:w-full">{children}</div>
              <SheetFooter>
                {canReset && (
                  <Button variant="secondary" onClick={onReset}>
                    Сбросить
                  </Button>
                )}
                <Button onClick={() => setOpen(false)}>Показать</Button>
              </SheetFooter>
            </SheetContent>
          </Sheet>
        </>
      )}

      {reset && <div className="hidden bp-200:flex">{reset}</div>}
      {/* На мобилке действия — отдельной строкой, чтобы поиск не сжимался. */}
      {actions && (
        <div className="order-last flex w-full items-center gap-100 bp-200:order-none bp-200:ml-auto bp-200:w-auto">
          {actions}
        </div>
      )}
    </div>
  );
}
