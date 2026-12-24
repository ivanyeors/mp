"use client"

import * as React from "react"
import { useTheme } from "next-themes"

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

type TriggerRef = React.RefObject<HTMLButtonElement | null>

function TriggerStandIn({ target, ref }: { target: TriggerRef; ref?: React.Ref<HTMLButtonElement> }) {
  React.useImperativeHandle(ref, () => target.current as HTMLButtonElement, [target])
  return null
}

export function ModeToggleMenu({
  triggerRef,
  triggerId,
  menuId,
  focusFirstItemRef,
  open,
  onOpenChange,
}: {
  triggerRef: TriggerRef
  triggerId: string
  menuId: string
  focusFirstItemRef: React.RefObject<boolean>
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { setTheme } = useTheme()
  const focusFirstItem = (event: React.FocusEvent<HTMLElement>) => {
    if (!focusFirstItemRef.current) return
    focusFirstItemRef.current = false
    if (event.target === event.currentTarget) {
      event.currentTarget.querySelector<HTMLElement>("[role=menuitem]")?.focus()
    }
  }

  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>
        <TriggerStandIn target={triggerRef} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" id={menuId} aria-labelledby={triggerId} onFocus={focusFirstItem}>
        <DropdownMenuItem onClick={() => setTheme("light")}>
          Light
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => setTheme("dark")}>
          Dark
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => setTheme("system")}>
          System
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
