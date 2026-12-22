import { useEffect, useEffectEvent, type RefObject } from "react";

let owners = 0;

export const escapeIsOwned = () => owners > 0;

export function useOwnedEscape(box: RefObject<HTMLElement | null>, focusSelector: string, onEscape: () => void) {
  const fire = useEffectEvent((e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    onEscape();
  });
  useEffect(() => {
    owners += 1;
    const before = document.activeElement;
    box.current?.querySelector<HTMLElement>(focusSelector)?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => fire(e);
    window.addEventListener("keydown", onKey, true);
    return () => {
      owners -= 1;
      window.removeEventListener("keydown", onKey, true);
      if ((before instanceof HTMLElement || before instanceof SVGElement) && before.isConnected) before.focus({ preventScroll: true });
    };
  }, [box, focusSelector]);
}
