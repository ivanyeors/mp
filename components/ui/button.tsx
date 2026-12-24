"use client"

import * as React from "react"
import { Slot as SlotPrimitive } from "radix-ui"
import { cva, type VariantProps } from "class-variance-authority"

import { attachPress, playRipple } from "@/components/ui/spring-motion"
import { cn } from "cn"

const buttonVariants = cva(
  "relative overflow-hidden cursor-pointer inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-button text-sm font-medium transition-all disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 shrink-0 [&_svg]:shrink-0 outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive",
  {
    variants: {
      variant: {
        default: "btn-brand hover:cursor-pointer",
        onColor: "btn-on-color shadow-xs hover:cursor-pointer",
        destructive:
          "bg-destructive text-white shadow-xs hover:bg-destructive/90 active:bg-destructive/80 hover:cursor-pointer focus-visible:ring-destructive/20 dark:focus-visible:ring-destructive/40 dark:bg-destructive/60",
        outline:
          "btn-brand-outline hover:cursor-pointer",
        field:
          "rounded-field border bg-background shadow-xs hover:bg-accent hover:text-accent-foreground active:bg-press hover:cursor-pointer dark:bg-input/30 dark:border-input dark:hover:bg-input/50 dark:active:bg-press",
        secondary: "btn-brand-soft text-brand-ink shadow-xs hover:cursor-pointer",
        ghost:
          "hover:bg-accent hover:text-accent-foreground active:bg-press hover:cursor-pointer dark:hover:bg-accent/50",
        link: "link-brand link-brand-button hover:cursor-pointer",
      },
      size: {
        default: "h-9 max-md:min-h-11 px-4 py-2 has-[>svg]:px-3",
        sm: "h-8 max-md:min-h-11 gap-1.5 px-3 has-[>svg]:px-2.5",
        lg: "h-10 max-md:min-h-11 px-6 has-[>svg]:px-4",
        icon: "size-9 max-md:min-h-11 max-md:min-w-11",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

const rippleVariants = cva('absolute rounded-full size-5 pointer-events-none', {
  variants: {
    variant: {
      default: 'bg-white',
      onColor: 'bg-[rgb(43,105,188)]',
      destructive: 'bg-destructive',
      outline: 'bg-input',
      field: 'bg-input',
      secondary: 'bg-secondary',
      ghost: 'bg-accent',
      link: 'bg-[rgb(56,122,210)]',
    },
  },
  defaultVariants: {
    variant: 'default',
  },
})

type Ripple = {
  id: number;
  x: number;
  y: number;
}

type ButtonProps = React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
    rippleClassName?: string
    scale?: number
  }

function Button({
  className,
  variant,
  size,
  asChild = false,
  rippleClassName,
  scale = 10,
  onClick,
  ref,
  ...props
}: ButtonProps) {
  const [ripples, setRipples] = React.useState<Ripple[]>([])
  const buttonRef = React.useRef<HTMLButtonElement>(null)
  const setButtonRef = React.useCallback(
    (el: HTMLButtonElement | null) => {
      buttonRef.current = el
      if (typeof ref === "function") return ref(el)
      if (ref) ref.current = el
    },
    [ref],
  )
  React.useEffect(() => (buttonRef.current ? attachPress(buttonRef.current) : undefined), [])
  // A button that hands its ref to something else (a menu or dialog trigger)
  // presses but does not ripple.
  const ripplesOnClick = !ref
  // Each ripple clears itself after 600ms. A Button unmounted before then
  // cancels its timers, so none sets state afterwards: in a test that means
  // after jsdom is torn down, where React's update throws `window is not
  // defined` as an unhandled error and fails the run.
  const rippleTimers = React.useRef(new Set<ReturnType<typeof setTimeout>>())
  React.useEffect(() => {
    const timers = rippleTimers.current
    return () => {
      timers.forEach(clearTimeout)
      timers.clear()
    }
  }, [])

  const createRipple = React.useCallback(
    (event: React.MouseEvent<HTMLButtonElement>) => {
      const button = buttonRef.current
      if (!button || !ripplesOnClick) return

      const rect = button.getBoundingClientRect()
      const x = event.clientX - rect.left
      const y = event.clientY - rect.top

      const newRipple: Ripple = {
        id: Date.now(),
        x,
        y,
      }

      setRipples((prev) => [...prev, newRipple])

      const timer = setTimeout(() => {
        rippleTimers.current.delete(timer)
        setRipples((prev) => prev.filter((r) => r.id !== newRipple.id))
      }, 600)
      rippleTimers.current.add(timer)
    },
    [ripplesOnClick],
  )

  const handleClick = React.useCallback(
    (event: React.MouseEvent<HTMLButtonElement>) => {
      createRipple(event)
      if (onClick) {
        onClick(event)
      }
    },
    [createRipple, onClick],
  )

  if (asChild) {
    const Comp = SlotPrimitive.Slot
    return (
      <Comp
        {...props}
        ref={ref}
        onClick={handleClick}
        // A link styled as a button (Slot) presses in CSS instead of attachPress.
        className={cn(buttonVariants({ variant, size, className }), "active:scale-[0.97] motion-reduce:active:scale-100")}
      >
        {props.children}
      </Comp>
    )
  }

  return (
    <button
      data-slot="button"
      onClick={handleClick}
      className={cn(buttonVariants({ variant, size, className }))}
      tabIndex={0}
      {...props}
      ref={setButtonRef}
    >
      {props.children}
      {ripples.map((ripple) => (
        <span
          key={ripple.id}
          ref={(el) => playRipple(el, scale)}
          className={cn(
            rippleVariants({ variant, className: rippleClassName }),
          )}
          style={{
            top: ripple.y - 10,
            left: ripple.x - 10,
            opacity: 0,
          }}
        />
      ))}
    </button>
  )
}

export { Button, buttonVariants }
