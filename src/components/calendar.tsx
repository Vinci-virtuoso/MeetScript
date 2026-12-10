"use client";

// S-20 Calendar: the month grid from 768 px and the week strip on phones, beside the selected-day
// agenda. Days carry their full date as their name and their state as text plus colour; arrow keys
// move the selection one day (or one week with Up and Down). The component owns no data read: the
// page loads the window and the calendar only lays it out in the attendee's own day keys.
import * as React from "react";
import { cn } from "cn";

export interface CalendarOccurrence {
  id: string;
  title: string;
  startsAtUtc: number;
  endsAtUtc: number;
  state: string;
  dayKey: string;
}

export interface CalendarProps {
  occurrences: CalendarOccurrence[];
  /** The selected day as YYYY-MM-DD. */
  selected: string;
  onSelect: (dayKey: string) => void;
  /** The first day of the displayed month. */
  month: Date;
  onMonthChange: (month: Date) => void;
  /** The visitor's time zone, used for clock times. */
  timeZone: string;
  /** Today as YYYY-MM-DD in the visitor's zone. */
  today: string;
}

const ICONS = {
  left: <path d="m15 6-6 6 6 6" />,
  right: <path d="m9 6 6 6-6 6" />,
} as const;

function Icon({ shape, className }: { shape: React.ReactNode; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("size-5 shrink-0", className)}
      aria-hidden="true"
    >
      {shape}
    </svg>
  );
}

const pad = (value: number): string => String(value).padStart(2, "0");

export function keyOf(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function dateOf(key: string): Date {
  const [year, month, day] = key.split("-").map((part) => Number(part));
  return new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1);
}

function addDays(key: string, days: number): string {
  const date = dateOf(key);
  date.setDate(date.getDate() + days);
  return keyOf(date);
}

function monthStart(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function monthLabel(date: Date): string {
  return new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric" }).format(date);
}

function weekdayName(date: Date): string {
  return new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long" }).format(date);
}

function clock(value: number, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(value));
}

function monthCells(month: Date): Date[] {
  const first = monthStart(month);
  const offset = (first.getDay() + 6) % 7;
  const start = new Date(first);
  start.setDate(first.getDate() - offset);
  // Only the weeks the month needs: December 2026 draws five, never an empty sixth row.
  const daysInMonth = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const cells = Math.ceil((offset + daysInMonth) / 7) * 7;
  return Array.from({ length: cells }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index);
    return date;
  });
}

function weekCells(selected: string): Date[] {
  const date = dateOf(selected);
  const offset = (date.getDay() + 6) % 7;
  const start = new Date(date);
  start.setDate(date.getDate() - offset);
  return Array.from({ length: 7 }, (_, index) => {
    const cell = new Date(start);
    cell.setDate(start.getDate() + index);
    return cell;
  });
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function chipClass(state: string): string {
  if (state === "conflict") return "bg-warning-soft text-warning";
  if (state === "cancelled") return "bg-transparent text-text-muted line-through shadow-[inset_0_0_0_1px_var(--color-border)]";
  if (state === "blocked") return "bg-info-soft text-info";
  if (state === "missed") return "bg-surface-subtle text-text-muted";
  return "bg-surface-subtle text-text";
}

export function Calendar({ occurrences, selected, onSelect, month, onMonthChange, timeZone, today }: CalendarProps) {
  const byDay = React.useMemo(() => {
    const map = new Map<string, CalendarOccurrence[]>();
    for (const occurrence of occurrences) {
      const list = map.get(occurrence.dayKey) ?? [];
      list.push(occurrence);
      map.set(occurrence.dayKey, list);
    }
    for (const list of map.values()) list.sort((a, b) => a.startsAtUtc - b.startsAtUtc);
    return map;
  }, [occurrences]);

  const cells = monthCells(month);
  const week = weekCells(selected);

  function move(nextKey: string): void {
    const next = dateOf(nextKey);
    if (next.getMonth() !== month.getMonth() || next.getFullYear() !== month.getFullYear()) {
      onMonthChange(monthStart(next));
    }
    onSelect(nextKey);
    requestAnimationFrame(() => {
      const target = document.querySelector<HTMLElement>(`[data-day="${nextKey}"]`);
      target?.focus();
    });
  }

  function onDayKeyDown(event: React.KeyboardEvent, dayKey: string): void {
    const delta = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : event.key === "ArrowUp" ? -7 : event.key === "ArrowDown" ? 7 : 0;
    if (delta === 0) return;
    event.preventDefault();
    move(addDays(dayKey, delta));
  }

  function goToday(): void {
    onMonthChange(monthStart(dateOf(today)));
    onSelect(today);
  }

  function shiftMonth(delta: number): void {
    const next = new Date(month.getFullYear(), month.getMonth() + delta, 1);
    onMonthChange(next);
    const first = keyOf(next);
    onSelect(first);
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto font-heading text-h2 font-normal leading-heading text-text">{monthLabel(month)}</h2>
        <button
          type="button"
          onClick={() => shiftMonth(-1)}
          aria-label="Previous month"
          className="inline-flex size-11 items-center justify-center rounded-full border border-border-control text-text hover:bg-surface-subtle"
        >
          <Icon shape={ICONS.left} />
        </button>
        <button
          type="button"
          onClick={() => shiftMonth(1)}
          aria-label="Next month"
          className="inline-flex size-11 items-center justify-center rounded-full border border-border-control text-text hover:bg-surface-subtle"
        >
          <Icon shape={ICONS.right} />
        </button>
        <button
          type="button"
          onClick={goToday}
          className="inline-flex min-h-11 items-center justify-center rounded-full border border-border-control px-4 text-sm font-semibold text-text hover:bg-surface-subtle"
        >
          Today
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1 min-[768px]:hidden" role="group" aria-label={`Week of ${weekdayName(week[0] ?? dateOf(selected))}`}>
        {week.map((date) => {
          const key = keyOf(date);
          const count = byDay.get(key)?.length ?? 0;
          return (
            <button
              key={key}
              type="button"
              data-day={key}
              aria-pressed={key === selected}
              aria-current={key === today ? "date" : undefined}
              aria-label={`${weekdayName(date)}, ${count === 1 ? "1 meeting" : count === 0 ? "no meetings" : `${count} meetings`}`}
              onClick={() => onSelect(key)}
              onKeyDown={(event) => onDayKeyDown(event, key)}
              className={cn(
                "grid min-h-16 justify-items-center gap-0.5 rounded-[var(--radius-md)] px-1 py-2 text-text",
                key === selected && "bg-action text-action-text",
              )}
            >
              <span aria-hidden="true" className={cn("font-mono text-caption uppercase tracking-label", key === selected ? "text-action-text" : "text-text-muted")}>
                {new Intl.DateTimeFormat("en-GB", { weekday: "short" }).format(date)}
              </span>
              <span aria-hidden="true" className={cn("text-base font-medium tabular-nums", key === today && key !== selected && "underline decoration-2 underline-offset-4")}>
                {date.getDate()}
              </span>
              <span aria-hidden="true" className="flex min-h-1.5 gap-[3px]">
                {Array.from({ length: Math.min(count, 2) }, (_, index) => (
                  <i key={index} className={cn("size-[5px] rounded-full", key === selected ? "bg-action-text" : "bg-text-muted")} />
                ))}
              </span>
            </button>
          );
        })}
      </div>

      <div className="hidden grid-cols-7 overflow-hidden rounded-[var(--radius-md)] border-l border-t border-border min-[768px]:grid" role="group" aria-label={monthLabel(month)}>
        {WEEKDAYS.map((name) => (
          <div key={name} aria-hidden="true" className="border-b border-r border-border bg-surface px-2 py-2 font-mono text-caption uppercase tracking-label text-text-muted">
            {name}
          </div>
        ))}
        {cells.map((date) => {
          const key = keyOf(date);
          const inMonth = date.getMonth() === month.getMonth() && date.getFullYear() === month.getFullYear();
          const dayOccurrences = byDay.get(key) ?? [];
          if (!inMonth) {
            return (
              <div key={key} aria-hidden="true" className="min-h-28 border-b border-r border-border bg-surface-sunken p-2 text-caption text-text-muted">
                <span className="inline-grid size-7 place-items-center">{date.getDate()}</span>
              </div>
            );
          }
          const count = dayOccurrences.length;
          const name = `${weekdayName(date)}, ${count === 1 ? "1 meeting" : count === 0 ? "no meetings" : `${count} meetings`}`;
          return (
            <div
              key={key}
              className={cn(
                "relative grid min-h-28 content-start gap-1 border-b border-r border-border bg-surface p-2 text-caption",
                key === selected && "shadow-[inset_0_0_0_2px_var(--color-text)]",
              )}
            >
              <button
                type="button"
                data-day={key}
                aria-label={name}
                aria-pressed={key === selected}
                aria-current={key === today ? "date" : undefined}
                onClick={() => onSelect(key)}
                onKeyDown={(event) => onDayKeyDown(event, key)}
                className="inline-grid size-9 place-items-center rounded-full text-sm tabular-nums text-text hover:bg-surface-subtle"
              >
                {/* The drawn chip stays 28 px; the hit area is 36 px from 768 px, like every dense control. */}
                <span className={cn("inline-grid size-7 place-items-center rounded-full", key === today && "bg-action text-action-text")}>{date.getDate()}</span>
              </button>
              {dayOccurrences.slice(0, 3).map((occurrence) => (
                <span key={occurrence.id} aria-hidden="true" className={cn("block min-w-0 truncate rounded-[var(--radius-xs)] px-1 py-0.5", chipClass(occurrence.state))}>
                  <span className="mr-1 font-mono tabular-nums">{clock(occurrence.startsAtUtc, timeZone)}</span>
                  {occurrence.title}
                </span>
              ))}
              {count > 3 && <span className="px-1 text-text-muted">{count - 3} more</span>}
            </div>
          );
        })}
      </div>

      <p className="flex flex-wrap items-center gap-2 gap-x-5 text-sm text-text-muted">
        <span className="inline-flex items-center gap-2">
          <i aria-hidden="true" className="inline-block size-2.5 rounded-full bg-text" />
          Scheduled
        </span>
        <span>Amber: conflict</span>
        <span>Struck through: cancelled</span>
        <span>Blue: on hold</span>
      </p>
    </div>
  );
}
