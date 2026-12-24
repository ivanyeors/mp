"use client";

import { useEffect, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/button";
import { failedPart } from "@/lib/failed-part";
import { FAILED_PART } from "@/lib/i18n/messages/shell";
import { getLocaleOrDefault } from "@/lib/i18n/routing";

const stop = (event: Event) => event.stopPropagation();
const OPEN_LAYER = ":is([role=menu],[role=listbox],[role=dialog],[role=alertdialog])[data-state=open]";

/**
 * Inside an open dialog the notice is one of its elements, so the dialog's focus
 * trap and its hiding of the rest of the page leave it alone, and the top layer
 * keeps it in the corner of the screen. The dialog also takes a press or a focus
 * that it did not render for one outside itself, so it never hears of these.
 * Escape goes to the notice first, but a menu or dialog opened after it, which
 * holds the focus and does not contain the notice, closes before it.
 */
function present(node: HTMLDivElement | null, takesFocus: boolean) {
  if (!node) return;
  const cameFrom = document.activeElement;
  node.showPopover?.();
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || event.isComposing) return;
    const layer = event.target instanceof Element ? event.target.closest(OPEN_LAYER) : null;
    if (layer && node.isConnected && !layer.contains(node)) return;
    if (node.isConnected) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
    failedPart.dismiss();
  };
  node.addEventListener("pointerdown", stop);
  node.addEventListener("focusin", stop);
  window.addEventListener("keydown", onKeyDown, true);
  if (takesFocus) node.focus({ preventScroll: true });
  return () => {
    node.removeEventListener("pointerdown", stop);
    node.removeEventListener("focusin", stop);
    window.removeEventListener("keydown", onKeyDown, true);
    if (node.contains(document.activeElement) && cameFrom instanceof HTMLElement) cameFrom.focus({ preventScroll: true });
  };
}
const presentAndFocus = (node: HTMLDivElement | null) => present(node, true);
const presentOnly = (node: HTMLDivElement | null) => present(node, false);

let shownCount = 0;
const keys = new WeakMap<object, number>();
const keyOf = (notice: object) => {
  if (!keys.has(notice)) keys.set(notice, (shownCount += 1));
  return keys.get(notice);
};

export function FailedPartNotice() {
  const pathname = usePathname() ?? "/";
  const notice = useSyncExternalStore(failedPart.subscribe, failedPart.current, () => null);
  useEffect(() => failedPart.dismiss, [pathname]);
  if (!notice || notice.pathname !== pathname) return null;
  const copy = FAILED_PART[getLocaleOrDefault(pathname)];
  return createPortal(
    <div
      key={keyOf(notice)}
      ref={notice.text === "late" ? presentOnly : presentAndFocus}
      role="alert"
      popover="manual"
      tabIndex={-1}
      className="pointer-events-auto fixed inset-auto left-4 z-[70] m-0 flex max-w-[min(22rem,calc(100vw-7rem))] flex-col gap-3 rounded-xl border bg-popover p-4 text-sm text-popover-foreground shadow-lg outline-none"
      style={{
        bottom:
          "calc(max(var(--safe-bottom), var(--app-dock-clearance), var(--mobile-bottom-bar-height, 0px)) + var(--analytics-notice-clearance, 0px) + 1rem)",
      }}
    >
      <p>{copy[notice.text]}</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" onClick={() => window.location.reload()}>
          {copy.reload}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={failedPart.dismiss}>
          {copy.close}
        </Button>
      </div>
    </div>,
    notice.home,
  );
}
