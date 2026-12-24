"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import { Moon, Sun } from "lucide-react"

import { Button } from "@/components/ui/button"
import { openWhenLoaded } from "@/lib/open-when-loaded"
import { persistently } from "@/lib/persistent-load"
import { warmUp } from "@/lib/warm-up"

const loadMenu = persistently(() => import("@/components/ui/mode-toggle-menu"))
const ModeToggleMenu = dynamic(() => loadMenu().then((m) => m.ModeToggleMenu), { ssr: false })

/**
 * The button is here from the first paint; the menu it opens (and the menu
 * library under it) comes later. The menu treats this button as its trigger, so
 * the button is never swapped out: it keeps its focus and its hover.
 */
export function ModeToggle() {
  const id = React.useId()
  const menuId = `${id}-menu`
  const triggerRef = React.useRef<HTMLButtonElement>(null)
  const openedByKeyRef = React.useRef(false)
  const [open, setOpen] = React.useState(false)
  // The closed menu mounts as soon as the button is reached for, so that it
  // sees the key that opens it (a menu opened by keyboard focuses its first item).
  const [mounted, setMounted] = React.useState(false)

  React.useEffect(() => warmUp(loadMenu), [])

  const show = () => {
    setMounted(true)
    openWhenLoaded([loadMenu], () => setOpen(true))
  }
  const toggle = () => (open ? setOpen(false) : show())

  return (
    <>
      <Button
        ref={triggerRef}
        data-slot="dropdown-menu-trigger"
        type="button"
        id={id}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        data-state={open ? "open" : "closed"}
        variant="outline"
        size="icon"
        className="h-8 w-8 rounded-full"
        onPointerEnter={() => setMounted(true)}
        onFocus={() => setMounted(true)}
        onPointerDown={(event) => {
          if (event.button !== 0 || event.ctrlKey) return
          // Opening: leave focus for the menu to take.
          if (!open) event.preventDefault()
          openedByKeyRef.current = false
          toggle()
        }}
        onKeyDown={(event) => {
          if (event.key !== "Enter" && event.key !== " " && event.key !== "ArrowDown") return
          event.preventDefault()
          openedByKeyRef.current = !open
          if (event.key !== "ArrowDown") return toggle()
          show()
        }}
      >
        <Sun className="h-[1.2rem] w-[1.2rem] scale-100 rotate-0 transition-all dark:scale-0 dark:-rotate-90" />
        <Moon className="absolute h-[1.2rem] w-[1.2rem] scale-0 rotate-90 transition-all dark:scale-100 dark:rotate-0" />
        <span className="sr-only">Toggle theme</span>
      </Button>
      {mounted ? (
        <ModeToggleMenu
          triggerRef={triggerRef}
          triggerId={id}
          menuId={menuId}
          focusFirstItemRef={openedByKeyRef}
          open={open}
          onOpenChange={setOpen}
        />
      ) : null}
    </>
  )
}
