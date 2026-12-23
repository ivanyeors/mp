"use client"

import * as React from "react"
import { Clock } from "lucide-react"

import { cn } from "cn"
import { Button } from "@/components/ui/button"
import { formResetRef } from "@/components/ui/form-reset"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"

// Every time of day the platform asks for goes through TimePicker, never a
// browser <input type="time"> (lint: mp/no-native-date-input): each phone draws
// that as its own wheel, and none match the rest of the platform. Values are
// the strings that input gave: "HH:mm" on the 24-hour clock, "" for none.

const CLOCK = /^([01]\d|2[0-3]):([0-5]\d)$/

type Time = { hour: number; minute: number }
type Period = "am" | "pm"

const pad = (n: number) => String(n).padStart(2, "0")

function parseClock(clock: string | undefined): Time | null {
  const match = CLOCK.exec(clock ?? "")
  return match ? { hour: Number(match[1]), minute: Number(match[2]) } : null
}

const toClock = ({ hour, minute }: Time) => `${pad(hour)}:${pad(minute)}`
const hour12Of = (hour: number) => hour % 12 || 12
const periodOf = (hour: number): Period => (hour < 12 ? "am" : "pm")

/** "22:05" as "10:05 pm", the way the account pages print a time. */
export function clockLabel(clock: string): string {
  const time = parseClock(clock)
  return time ? `${hour12Of(time.hour)}:${pad(time.minute)} ${periodOf(time.hour)}` : clock
}

const HOURS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
const PERIODS: Period[] = ["am", "pm"]

function minutesFor(step: number, ...always: (number | undefined)[]): number[] {
  const every = Number.isInteger(step) && step >= 1 && step <= 30 ? step : 5
  const minutes = new Set<number>()
  for (let m = 0; m < 60; m += every) minutes.add(m)
  for (const m of always) if (m !== undefined) minutes.add(m)
  return [...minutes].sort((a, b) => a - b)
}

/** Up and down move within a column, left and right between columns. */
function moveFocus(event: React.KeyboardEvent<HTMLDivElement>) {
  const from = event.target instanceof HTMLButtonElement ? event.target : null
  const column = from?.parentElement
  if (!from || !column) return
  const options = [...column.querySelectorAll("button")]
  const columns = [...event.currentTarget.querySelectorAll("[data-column]")]
  const beside = (offset: number) => columns[columns.indexOf(column) + offset]?.querySelector('button[tabindex="0"]')
  let to: Element | null | undefined
  if (event.key === "ArrowDown") to = options[options.indexOf(from) + 1]
  else if (event.key === "ArrowUp") to = options[options.indexOf(from) - 1]
  else if (event.key === "Home") to = options[0]
  else if (event.key === "End") to = options[options.length - 1]
  else if (event.key === "ArrowRight") to = beside(1)
  else if (event.key === "ArrowLeft") to = beside(-1)
  else return
  event.preventDefault()
  if (to instanceof HTMLElement) to.focus()
}

function Column<T extends number | string>({
  label,
  options,
  chosen,
  near,
  format,
  onPick,
}: {
  label: string
  options: readonly T[]
  chosen: T | null
  /** Where the column opens, and where Tab lands, while nothing is chosen. */
  near: T
  format: (option: T) => string
  onPick: (option: T) => void
}) {
  // Centred once, as the popover opens; a tap must not move the list under the finger.
  const centred = React.useRef(false)
  const centre = (option: HTMLButtonElement | null) => {
    const column = option?.parentElement
    if (!option || !column || centred.current) return
    centred.current = true
    column.scrollTop = option.offsetTop - (column.clientHeight - option.clientHeight) / 2
  }
  return (
    <div
      role="group"
      aria-label={label}
      data-column={label}
      className="relative flex max-h-56 flex-col gap-0.5 overflow-y-auto overscroll-contain p-0.5 [scrollbar-width:none]"
    >
      {options.map((option) => {
        const active = option === chosen
        const anchor = active || (chosen === null && option === near)
        return (
          <button
            key={option}
            type="button"
            ref={anchor ? centre : undefined}
            aria-pressed={active}
            tabIndex={anchor ? 0 : -1}
            className={cn(
              "min-h-11 w-14 shrink-0 rounded-md text-sm tabular-nums outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 md:min-h-8",
              active
                ? "bg-primary font-medium text-primary-foreground"
                : "text-foreground hover:bg-muted active:bg-press",
            )}
            onClick={() => onPick(option)}
          >
            {format(option)}
          </button>
        )
      })}
    </div>
  )
}

type TimePickerProps = {
  value?: string
  defaultValue?: string
  onChange?: (clock: string) => void
  id?: string
  name?: string
  /** Minutes between the choices in the minute column. */
  step?: number
  /** The time the columns open at while nothing is chosen. Its minute is always offered, whatever the step. */
  openAt?: string
  placeholder?: string
  disabled?: boolean
  className?: string
  "aria-label"?: string
}

function TimePicker({
  value,
  defaultValue = "",
  onChange,
  id,
  name,
  step = 5,
  openAt = "09:00",
  placeholder = "Pick a time",
  disabled = false,
  className,
  "aria-label": ariaLabel,
}: TimePickerProps) {
  const textId = React.useId()
  // Uncontrolled, it follows defaultValue until the person picks, as a browser input does.
  const [picked, setPicked] = React.useState<string | null>(null)
  const [open, setOpen] = React.useState(false)
  // A form's reset puts it back on defaultValue, as it does a browser input.
  const followFormReset = React.useMemo(() => formResetRef(() => setPicked(null)), [])
  const current = value ?? picked ?? defaultValue
  const chosen = parseClock(current)
  const start = parseClock(openAt) ?? { hour: 9, minute: 0 }
  const from = chosen ?? start

  const set = (next: Time) => {
    const clock = toClock(next)
    if (clock === current) return
    setPicked(clock)
    onChange?.(clock)
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="field"
          disabled={disabled}
          aria-label={ariaLabel}
          aria-describedby={textId}
          data-slot="time-picker"
          className={cn("w-full justify-start font-normal", !chosen && "text-muted-foreground", className)}
        >
          <Clock className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <span id={textId} className="truncate tabular-nums">
            {chosen ? clockLabel(current) : placeholder}
          </span>
        </Button>
      </PopoverTrigger>
      {name ? <input ref={followFormReset} type="hidden" name={name} value={chosen ? current : ""} /> : null}
      <PopoverContent className="w-auto p-0" align="start" aria-label={ariaLabel ? `${ariaLabel}, choose a time` : "Choose a time"}>
        <div className="flex gap-1 p-2" onKeyDown={moveFocus}>
          <Column
            label="Hour"
            options={HOURS}
            chosen={chosen ? hour12Of(chosen.hour) : null}
            near={hour12Of(start.hour)}
            format={String}
            onPick={(hour) => set({ hour: (hour % 12) + (from.hour < 12 ? 0 : 12), minute: from.minute })}
          />
          <Column
            label="Minute"
            options={minutesFor(step, chosen?.minute, start.minute)}
            chosen={chosen ? chosen.minute : null}
            near={start.minute}
            format={pad}
            onPick={(minute) => set({ hour: from.hour, minute })}
          />
          <Column
            label="AM or PM"
            options={PERIODS}
            chosen={chosen ? periodOf(chosen.hour) : null}
            near={periodOf(start.hour)}
            format={(period) => period}
            onPick={(period) => set({ hour: (from.hour % 12) + (period === "am" ? 0 : 12), minute: from.minute })}
          />
        </div>
        <div className="border-t p-2">
          <Button type="button" variant="ghost" size="sm" className="w-full" onClick={() => setOpen(false)}>
            Done
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}

export { TimePicker }
