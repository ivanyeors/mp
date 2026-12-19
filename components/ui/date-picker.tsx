"use client"

import * as React from "react"
import { endOfMonth, startOfMonth, subMonths } from "date-fns"
import { CalendarIcon, X } from "lucide-react"
import type { Matcher } from "react-day-picker"

import { cn } from "cn"
import { useIsMobile } from "@/hooks/use-mobile"
import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Input } from "@/components/ui/input"
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from "@/components/ui/popover"

// Every date the platform asks for goes through DatePicker, DateRangePicker or
// DateTimePicker, never a browser <input type="date|datetime-local|month|week">
// (lint: mp/no-native-date-input). Values are the strings those inputs gave:
// "yyyy-MM-dd" for a day, "yyyy-MM-ddTHH:mm" for a day and a time, "" for none.

const YMD = /^\d{4}-\d{2}-\d{2}$/

export function isYmd(value: string | undefined): value is string {
  return !!value && YMD.test(value)
}

export function parseYmd(ymd: string): Date {
  const [y, m, d] = ymd.split("-").map(Number)
  return new Date(y, m - 1, d)
}

export function formatYmd(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

// Labels are formatted from the string itself, in UTC, so the server and every
// browser print the same day whatever their time zone.
const DAY_LABEL = new Intl.DateTimeFormat("en-SG", {
  timeZone: "UTC",
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
})
const SHORT_DAY_LABEL = new Intl.DateTimeFormat("en-SG", {
  timeZone: "UTC",
  day: "numeric",
  month: "short",
  year: "numeric",
})
const MONTH_LABEL = new Intl.DateTimeFormat("en-SG", { timeZone: "UTC", month: "short", year: "numeric" })

export function dateLabel(ymd: string, format: "day" | "short" | "month" = "day"): string {
  const formatter = format === "month" ? MONTH_LABEL : format === "short" ? SHORT_DAY_LABEL : DAY_LABEL
  return formatter.format(new Date(`${ymd}T00:00:00Z`))
}

function limitsOf(min: string | undefined, max: string | undefined) {
  const disabled: Matcher[] = []
  if (isYmd(min)) disabled.push({ before: parseYmd(min) })
  if (isYmd(max)) disabled.push({ after: parseYmd(max) })
  return {
    disabled,
    startMonth: isYmd(min) ? parseYmd(min) : undefined,
    endMonth: isYmd(max) ? parseYmd(max) : undefined,
  }
}

function asList(matcher: Matcher | Matcher[] | undefined): Matcher[] {
  if (matcher === undefined) return []
  return Array.isArray(matcher) ? matcher : [matcher]
}

type DatePickerProps = {
  value?: string
  defaultValue?: string
  onChange?: (ymd: string) => void
  id?: string
  name?: string
  min?: string
  max?: string
  placeholder?: string
  clearable?: boolean
  disabled?: boolean
  disabledDays?: Matcher | Matcher[]
  month?: Date
  onMonthChange?: (month: Date) => void
  open?: boolean
  onOpenChange?: (open: boolean) => void
  className?: string
  "aria-label"?: string
}

function DatePicker({
  value,
  defaultValue = "",
  onChange,
  id,
  name,
  min,
  max,
  placeholder = "Pick a date",
  clearable = false,
  disabled = false,
  disabledDays,
  month,
  onMonthChange,
  open,
  onOpenChange,
  className,
  "aria-label": ariaLabel,
}: DatePickerProps) {
  const textId = React.useId()
  const [ownValue, setOwnValue] = React.useState(defaultValue)
  const [ownOpen, setOwnOpen] = React.useState(false)
  const current = value ?? ownValue
  const isOpen = open ?? ownOpen
  const selected = isYmd(current) ? parseYmd(current) : undefined
  const limits = limitsOf(min, max)
  const thisYear = new Date().getFullYear()

  const setOpen = (next: boolean) => {
    setOwnOpen(next)
    onOpenChange?.(next)
  }
  const set = (next: string) => {
    if (next !== current) {
      setOwnValue(next)
      onChange?.(next)
    }
    setOpen(false)
  }

  return (
    <Popover open={isOpen} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="field"
          disabled={disabled}
          aria-label={ariaLabel}
          aria-describedby={textId}
          data-slot="date-picker"
          className={cn("w-full justify-start font-normal", !selected && "text-muted-foreground", className)}
        >
          <CalendarIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <span id={textId} className="truncate">
            {selected ? dateLabel(current) : placeholder}
          </span>
        </Button>
      </PopoverTrigger>
      {name ? <input type="hidden" name={name} value={selected ? current : ""} /> : null}
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          captionLayout="dropdown"
          showOutsideDays={false}
          selected={selected}
          defaultMonth={selected}
          month={month}
          onMonthChange={onMonthChange}
          startMonth={limits.startMonth ?? new Date(thisYear - 100, 0, 1)}
          endMonth={limits.endMonth ?? new Date(thisYear + 5, 11, 1)}
          disabled={[...limits.disabled, ...asList(disabledDays)]}
          onSelect={(_, day) => set(formatYmd(day))}
        />
        {clearable && selected ? (
          <div className="border-t p-2">
            <Button type="button" variant="ghost" size="sm" className="w-full" onClick={() => set("")}>
              Clear date
            </Button>
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  )
}

type DateTimePickerProps = {
  value: string
  onChange: (value: string) => void
  id?: string
  defaultTime?: string
  clearable?: boolean
  disabled?: boolean
  className?: string
  "aria-label": string
}

function DateTimePicker({
  value,
  onChange,
  id,
  defaultTime = "00:00",
  clearable = false,
  disabled = false,
  className,
  "aria-label": ariaLabel,
}: DateTimePickerProps) {
  const [day = "", time = ""] = value.split("T")
  const hasDay = isYmd(day)
  return (
    <div className={cn("flex min-w-0 gap-2", className)}>
      <DatePicker
        id={id}
        value={hasDay ? day : ""}
        clearable={clearable}
        disabled={disabled}
        aria-label={ariaLabel}
        className="min-w-0 flex-1"
        onChange={(next) => onChange(next ? `${next}T${time.slice(0, 5) || defaultTime}` : "")}
      />
      <Input
        type="time"
        value={hasDay ? time.slice(0, 5) : ""}
        disabled={disabled || !hasDay}
        aria-label={`${ariaLabel}, time`}
        className="w-28 shrink-0 tabular-nums"
        onChange={(e) => {
          if (hasDay && e.target.value) onChange(`${day}T${e.target.value.slice(0, 5)}`)
        }}
      />
    </div>
  )
}

type DateRange = { from: string; to: string }

type DateRangePickerProps = {
  value: DateRange
  onChange: (next: DateRange) => void
  unit?: "day" | "month"
  min?: string
  max?: string
  clearable?: boolean
  className?: string
  "aria-label"?: string
}

function DateRangePicker({
  value,
  onChange,
  unit = "day",
  min,
  max,
  clearable = false,
  className,
  "aria-label": ariaLabel = "Dates",
}: DateRangePickerProps) {
  const isMobile = useIsMobile()
  const [edge, setEdge] = React.useState<"from" | "to" | null>(null)
  const limits = limitsOf(min, max)
  const from = isYmd(value.from) ? parseYmd(value.from) : undefined
  const to = isYmd(value.to) ? parseYmd(value.to) : undefined
  const noun = unit === "month" ? "month" : "date"
  const edgeName = (which: "from" | "to") => (which === "from" ? `Start ${noun}` : `End ${noun}`)

  const pick = (day: Date) => {
    if (!edge) return
    const first = formatYmd(unit === "month" ? startOfMonth(day) : day)
    const last = formatYmd(unit === "month" ? endOfMonth(day) : day)
    const next =
      edge === "from"
        ? { from: first, to: isYmd(value.to) && value.to < first ? last : value.to }
        : { from: isYmd(value.from) && value.from > last ? first : value.from, to: last }
    if (next.from !== value.from || next.to !== value.to) onChange(next)
    setEdge(null)
  }

  const shownMonth = (which: "from" | "to") => {
    const anchor = which === "from" ? (from ?? to) : (to ?? from)
    if (!anchor || isMobile || which === "from") return anchor
    return subMonths(anchor, 1)
  }

  const edgeButton = (which: "from" | "to") => {
    const v = value[which]
    return (
      <button
        type="button"
        aria-expanded={edge === which}
        className={cn(
          "inline-flex min-h-11 flex-1 items-center justify-center rounded-md px-2 text-xs font-medium whitespace-nowrap transition-colors active:bg-press sm:flex-none md:min-h-7",
          edge === which ? "bg-muted text-foreground" : "hover:bg-muted/60 hover:text-foreground",
          isYmd(v) ? "text-foreground" : "text-muted-foreground",
        )}
        onClick={() => setEdge(which)}
      >
        <span className="sr-only">{edgeName(which)}: </span>
        {isYmd(v) ? dateLabel(v, unit === "month" ? "month" : "short") : edgeName(which)}
      </button>
    )
  }

  return (
    <Popover open={edge !== null} onOpenChange={(open) => !open && setEdge(null)}>
      <PopoverAnchor asChild>
        <div
          role="group"
          aria-label={ariaLabel}
          data-slot="date-range-picker"
          className={cn(
            "inline-flex min-h-11 w-full items-center gap-1 rounded-field border bg-background p-1 shadow-xs sm:w-auto md:min-h-9 dark:border-input dark:bg-input/30",
            className,
          )}
        >
          <CalendarIcon className="ml-1 size-4 shrink-0 text-muted-foreground" aria-hidden />
          {edgeButton("from")}
          <span className="px-1 text-xs text-muted-foreground" aria-hidden>
            to
          </span>
          {edgeButton("to")}
          {clearable && (from || to) ? (
            <button
              type="button"
              aria-label={`Clear ${ariaLabel.toLowerCase()}`}
              className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground active:bg-press md:min-h-7 md:min-w-7"
              onClick={() => onChange({ from: "", to: "" })}
            >
              <X className="size-3.5" aria-hidden />
            </button>
          ) : null}
        </div>
      </PopoverAnchor>
      <PopoverContent className="w-auto p-0" align={isMobile ? "center" : "end"}>
        <div className="border-b px-4 py-2 text-xs text-muted-foreground">
          {edge ? `Pick the ${edgeName(edge).toLowerCase()}` : null}
        </div>
        {edge ? (
          <Calendar
            key={edge}
            mode="range"
            selected={{ from, to }}
            numberOfMonths={isMobile ? 1 : 2}
            defaultMonth={shownMonth(edge)}
            startMonth={limits.startMonth}
            endMonth={limits.endMonth}
            disabled={limits.disabled}
            onSelect={(_, day) => pick(day)}
          />
        ) : null}
        {clearable && edge && value[edge] ? (
          <div className="border-t p-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="w-full"
              onClick={() => {
                onChange({ ...value, [edge]: "" })
                setEdge(null)
              }}
            >
              Clear {edgeName(edge).toLowerCase()}
            </Button>
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  )
}

export { DatePicker, DateRangePicker, DateTimePicker }
export type { DateRange }
