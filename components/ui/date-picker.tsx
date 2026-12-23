"use client"

import * as React from "react"
import { addDays, subMonths } from "date-fns"
import { CalendarIcon, X } from "lucide-react"
import type { Matcher } from "react-day-picker"

import { cn } from "cn"
import { useIsMobile } from "@/hooks/use-mobile"
import { Button } from "@/components/ui/button"
import { Calendar, CalendarDayButton } from "@/components/ui/calendar"
import { Input } from "@/components/ui/input"
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { isYmd } from "@/lib/format/ymd"

// Every date the platform asks for goes through DatePicker, DateRangePicker or
// DateTimePicker, never a browser <input type="date|datetime-local|month|week">
// (lint: mp/no-native-date-input). Values are the strings those inputs gave:
// "yyyy-MM-dd" for a day, "yyyy-MM-ddTHH:mm" for a day and a time, "" for none.

export { isYmd }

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

export function dateLabel(ymd: string, format: "day" | "short" = "day"): string {
  const formatter = format === "short" ? SHORT_DAY_LABEL : DAY_LABEL
  return formatter.format(new Date(`${ymd}T00:00:00Z`))
}

function limitsOf(min: string | undefined, max: string | undefined) {
  const thisYear = new Date().getFullYear()
  const disabled: Matcher[] = []
  if (isYmd(min)) disabled.push({ before: parseYmd(min) })
  if (isYmd(max)) disabled.push({ after: parseYmd(max) })
  return {
    disabled,
    startMonth: isYmd(min) ? parseYmd(min) : new Date(thisYear - 100, 0, 1),
    endMonth: isYmd(max) ? parseYmd(max) : new Date(thisYear + 5, 11, 1),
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
          startMonth={limits.startMonth}
          endMonth={limits.endMonth}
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
type DateRangePreset = { label: string; range: DateRange }
type Edge = "from" | "to"

const EDGE_NAME = { from: "Start date", to: "End date" } as const

const sameRange = (a: DateRange, b: DateRange) => a.from === b.from && a.to === b.to

function daysIn({ from, to }: DateRange): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1
}

function rangeSummary({ from, to }: DateRange): string {
  if (from && to) {
    const days = daysIn({ from, to })
    const span = days === 1 ? dateLabel(from, "short") : `${dateLabel(from, "short")} – ${dateLabel(to, "short")}`
    return `${span} · ${days} ${days === 1 ? "day" : "days"}`
  }
  if (from) return `From ${dateLabel(from, "short")}`
  if (to) return `Until ${dateLabel(to, "short")}`
  return "No dates chosen"
}

/** One click on the calendar: the range so far, and the edge still to choose (null when done). */
function pickDay(range: DateRange, edge: Edge, day: string, openEnded: boolean): { range: DateRange; next: Edge | null } {
  if (edge === "to") {
    if (range.from && day < range.from) return { range: { from: day, to: "" }, next: "to" }
    if (range.from || openEnded) return { range: { from: range.from, to: day }, next: null }
    return { range: { from: "", to: day }, next: "from" }
  }
  // Only the start was missing, so this click completes the range.
  if (!range.from && range.to && day <= range.to) return { range: { from: day, to: range.to }, next: null }
  return { range: { from: day, to: "" }, next: "to" }
}

// The band is painted on the cells, which touch, so it reads as one strip; the
// day buttons on top stay clear except at the two ends.
const BAND = "bg-primary/10 dark:bg-primary/15"
const RANGE_CLASS_NAMES = {
  root: "w-full md:w-fit",
  day: "group/day relative aspect-square h-full w-full p-0 text-center select-none",
  range_start: cn(BAND, "rounded-l-md"),
  range_middle: cn(BAND, "first:rounded-l-md last:rounded-r-md"),
  range_end: cn(BAND, "rounded-r-md"),
  today: "",
  disabled: "text-muted-foreground",
}
const MONTH_EDGES = {
  monthFirst: (day: Date) => day.getDate() === 1,
  monthLast: (day: Date) => addDays(day, 1).getDate() === 1,
}
const MONTH_EDGE_CLASS_NAMES = { monthFirst: "rounded-l-md", monthLast: "rounded-r-md" }

/** On mobile the presets are one scrolling row; start it at the active one. */
function showChip(chip: HTMLElement | null) {
  const row = chip?.parentElement
  if (chip && row) row.scrollLeft = chip.offsetLeft - row.offsetLeft - 8
}

function RangeDayButton({ className, ...props }: React.ComponentProps<typeof CalendarDayButton>) {
  const { today, preview } = props.modifiers
  return (
    <CalendarDayButton
      {...props}
      className={cn(
        "min-w-0 rounded-md max-md:min-h-0 max-md:min-w-0 md:min-w-(--cell-size) group-data-[focused=true]/day:ring-0 focus-visible:ring-[3px] group-data-[focused=true]/day:focus-visible:ring-[3px]",
        "data-[range-middle=true]:bg-transparent data-[range-middle=true]:hover:bg-primary/10",
        "data-[range-start=true]:hover:bg-primary data-[range-start=true]:hover:text-primary-foreground data-[range-end=true]:hover:bg-primary data-[range-end=true]:hover:text-primary-foreground data-[selected-single=true]:hover:bg-primary data-[selected-single=true]:hover:text-primary-foreground",
        today && "after:absolute after:bottom-1 after:left-1/2 after:size-1 after:-translate-x-1/2 after:rounded-full after:bg-current",
        preview &&
          "data-[range-end=true]:bg-transparent data-[range-end=true]:text-foreground data-[range-end=true]:ring-2 data-[range-end=true]:ring-primary data-[range-end=true]:ring-inset data-[range-end=true]:hover:bg-transparent data-[range-end=true]:hover:text-foreground",
        className,
      )}
    />
  )
}

type DateRangePickerProps = {
  value: DateRange
  /** Called once per finished range. Only a `clearable` picker can return an empty edge. */
  onChange: (next: DateRange) => void
  min?: string
  max?: string
  clearable?: boolean
  presets?: DateRangePreset[]
  className?: string
  "aria-label"?: string
}

function DateRangePicker({
  value,
  onChange,
  min,
  max,
  clearable = false,
  presets,
  className,
  "aria-label": ariaLabel = "Dates",
}: DateRangePickerProps) {
  const isMobile = useIsMobile()
  const [edge, setEdge] = React.useState<Edge | null>(null)
  // What has been clicked since the popover opened; null until the first click.
  const [draft, setDraft] = React.useState<DateRange | null>(null)
  const [hovered, setHovered] = React.useState<string | null>(null)
  const [month, setMonth] = React.useState<Date | undefined>(undefined)
  // Two presets can be the same range (in December, "This year" and "Last 12 months").
  const [chosenPreset, setChosenPreset] = React.useState<string | null>(null)
  const pillRef = React.useRef<HTMLDivElement>(null)
  const openerRef = React.useRef<HTMLButtonElement | null>(null)
  const leftByClickRef = React.useRef(false)
  // The calendar also moves focus by itself when the month changes; only a key pressed on a day previews.
  const keyedDayRef = React.useRef(false)
  const limits = limitsOf(min, max)

  const held = draft ?? value
  const current: DateRange = { from: isYmd(held.from) ? held.from : "", to: isYmd(held.to) ? held.to : "" }
  const previewing = edge === "to" && current.from !== "" && hovered !== null && hovered > current.from
  const shown = previewing ? { from: current.from, to: hovered } : current
  const matching = presets?.filter((p) => sameRange(p.range, current))
  const activePreset = matching?.find((p) => p.label === chosenPreset) ?? matching?.[0]

  const showEdge = (which: Edge) => {
    const anchor = current[which] || (edge ? "" : current.from || current.to)
    if (anchor) setMonth(which === "to" && !isMobile ? subMonths(parseYmd(anchor), 1) : parseYmd(anchor))
    else if (!edge) setMonth(undefined)
    setEdge(which)
    setHovered(null)
  }
  const close = () => {
    setEdge(null)
    setDraft(null)
    setHovered(null)
  }
  const commit = (next: DateRange) => {
    if (!sameRange(next, value)) onChange(next)
    close()
  }
  const pick = (day: Date) => {
    if (!edge) return
    const { range, next } = pickDay(current, edge, formatYmd(day), clearable)
    if (next === null) return commit(range)
    setDraft(range)
    setEdge(next)
    setHovered(null)
  }
  const leave = () => {
    leftByClickRef.current = true
    // An open-ended range is already complete with its start alone.
    if (clearable && draft?.from) commit(draft)
    else close()
  }
  const preview = (day: Date, modifiers: { disabled?: boolean }) => {
    if (!modifiers.disabled) setHovered(formatYmd(day))
  }

  const edgeButton = (which: Edge) => (
    <button
      type="button"
      aria-expanded={edge === which}
      className={cn(
        "inline-flex min-h-11 flex-1 items-center justify-center rounded-md px-2 text-xs font-medium whitespace-nowrap transition-colors active:bg-press sm:flex-none md:min-h-7",
        edge === which ? "bg-muted text-foreground" : "hover:bg-muted/60 hover:text-foreground",
        current[which] ? "text-foreground" : "text-muted-foreground",
      )}
      onClick={(e) => {
        openerRef.current = e.currentTarget
        leftByClickRef.current = false
        showEdge(which)
      }}
    >
      <span className="sr-only">{EDGE_NAME[which]}: </span>
      {current[which] ? dateLabel(current[which], "short") : EDGE_NAME[which]}
    </button>
  )

  const edgeStep = (which: Edge) => (
    <button
      type="button"
      aria-pressed={edge === which}
      className={cn(
        "flex min-h-11 min-w-0 flex-1 flex-col items-start justify-center rounded-md border px-3 py-1 text-left transition-colors active:bg-press md:w-36 md:flex-none",
        edge === which ? "border-primary" : "border-transparent hover:bg-muted/60",
      )}
      onClick={() => showEdge(which)}
    >
      <span className={cn("text-xs", edge === which ? "font-medium text-foreground" : "text-muted-foreground")}>
        {EDGE_NAME[which]}
      </span>
      <span
        className={cn(
          "text-sm tabular-nums",
          shown[which] && !(previewing && which === "to") ? "text-foreground" : "text-muted-foreground",
        )}
      >
        {shown[which] ? dateLabel(shown[which], "short") : edge === which ? "Pick a day" : "None"}
      </span>
    </button>
  )

  const other: Edge = edge === "from" ? "to" : "from"
  const canLeaveOpen = clearable && edge !== null && current[other] !== "" && (draft !== null || current[edge] !== "")

  return (
    <Popover open={edge !== null} onOpenChange={(open) => !open && leave()}>
      <PopoverAnchor asChild>
        <div
          ref={pillRef}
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
          {clearable && (current.from || current.to) ? (
            <button
              type="button"
              aria-label={`Clear ${ariaLabel.toLowerCase()}`}
              className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground active:bg-press md:min-h-7 md:min-w-7"
              onClick={() => commit({ from: "", to: "" })}
            >
              <X className="size-3.5" aria-hidden />
            </button>
          ) : null}
        </div>
      </PopoverAnchor>
      <PopoverContent
        className="max-h-(--radix-popover-content-available-height) w-[calc(100vw-1rem)] max-w-sm overflow-y-auto p-0 md:w-auto md:max-w-none"
        align={isMobile ? "center" : "end"}
        aria-label={ariaLabel}
        onEscapeKeyDown={(e) => {
          e.preventDefault()
          close()
        }}
        onInteractOutside={(e) => {
          // The pill's own buttons switch edge or clear; they do not dismiss.
          if (pillRef.current?.contains(e.target as Node)) e.preventDefault()
        }}
        onCloseAutoFocus={(e) => {
          e.preventDefault()
          if (!leftByClickRef.current) openerRef.current?.focus()
        }}
      >
        {edge ? (
          <>
            <div className="flex items-center gap-1 border-b p-2">
              {edgeStep("from")}
              <span className="text-muted-foreground" aria-hidden>
                →
              </span>
              {edgeStep("to")}
              <span className="sr-only" role="status">
                Choose the {EDGE_NAME[edge].toLowerCase()}
              </span>
            </div>
            <div className="flex flex-col md:flex-row">
              {presets?.length ? (
                <div
                  role="group"
                  aria-label="Quick ranges"
                  className="flex shrink-0 gap-2 overflow-x-auto border-b p-2 [scrollbar-width:none] md:w-36 md:flex-col md:gap-0.5 md:border-r md:border-b-0"
                >
                  {presets.map((preset) => {
                    const active = preset === activePreset
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        ref={active ? showChip : undefined}
                        aria-pressed={active}
                        className={cn(
                          "min-h-11 shrink-0 rounded-full border px-4 text-xs font-medium whitespace-nowrap transition-colors active:bg-press md:min-h-8 md:rounded-md md:border-0 md:px-2 md:text-left",
                          active
                            ? "border-primary bg-primary text-primary-foreground"
                            : "text-muted-foreground hover:bg-muted hover:text-foreground",
                        )}
                        onClick={() => {
                          setChosenPreset(preset.label)
                          commit(preset.range)
                        }}
                      >
                        {preset.label}
                      </button>
                    )
                  })}
                </div>
              ) : null}
              <div
                onMouseLeave={() => setHovered(null)}
                onKeyDownCapture={(e) => {
                  keyedDayRef.current = e.target instanceof Element && e.target.closest("td[data-day]") !== null
                }}
                onPointerDownCapture={() => {
                  keyedDayRef.current = false
                }}
                onChangeCapture={() => {
                  keyedDayRef.current = false
                }}
              >
                <Calendar
                  mode="range"
                  captionLayout="dropdown"
                  showOutsideDays={false}
                  fixedWeeks={!isMobile}
                  className={cn(
                    "w-full [--cell-size:--spacing(11)] md:w-fit md:[--cell-size:--spacing(8)]",
                    String.raw`max-md:[&_.rdp-caption\_label]:h-11`,
                  )}
                  classNames={RANGE_CLASS_NAMES}
                  components={{ DayButton: RangeDayButton }}
                  selected={{
                    from: shown.from ? parseYmd(shown.from) : undefined,
                    to: shown.to ? parseYmd(shown.to) : undefined,
                  }}
                  modifiers={{ ...MONTH_EDGES, preview: previewing ? parseYmd(hovered) : false }}
                  modifiersClassNames={MONTH_EDGE_CLASS_NAMES}
                  numberOfMonths={isMobile ? 1 : 2}
                  month={month}
                  defaultMonth={month}
                  onMonthChange={(next) => {
                    setMonth(next)
                    if (!keyedDayRef.current) setHovered(null)
                  }}
                  startMonth={limits.startMonth}
                  endMonth={limits.endMonth}
                  disabled={limits.disabled}
                  onSelect={(_, day) => pick(day)}
                  onDayMouseEnter={isMobile ? undefined : preview}
                  onDayFocus={(day, modifiers) => {
                    if (keyedDayRef.current) preview(day, modifiers)
                  }}
                />
              </div>
            </div>
            <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t py-1 pr-2 pl-4">
              <span data-slot="date-range-summary" className="py-1 text-xs text-muted-foreground tabular-nums">
                {rangeSummary(shown)}
              </span>
              {clearable && (current.from || current.to) ? (
                <span className="flex gap-1">
                  {canLeaveOpen ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="max-md:min-h-11"
                      onClick={() => commit({ ...current, [edge]: "" })}
                    >
                      No {EDGE_NAME[edge].toLowerCase()}
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="max-md:min-h-11"
                    onClick={() => commit({ from: "", to: "" })}
                  >
                    Clear
                  </Button>
                </span>
              ) : null}
            </div>
          </>
        ) : null}
      </PopoverContent>
    </Popover>
  )
}

export { DatePicker, DateRangePicker, DateTimePicker }
export type { DateRange, DateRangePreset }
