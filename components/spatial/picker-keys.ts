let openPickers = 0;

export const pickerOwnsKeys = () => openPickers > 0;

export function takeKeys(box: HTMLElement | null) {
  const before = document.activeElement;
  openPickers += 1;
  box?.querySelector<HTMLElement>("[role=menu]")?.focus({ preventScroll: true });
  return () => {
    openPickers -= 1;
    if ((before instanceof HTMLElement || before instanceof SVGElement) && before.isConnected) before.focus({ preventScroll: true });
  };
}

export function onEscapeBeforeDialogs(stepBack: () => void) {
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    stepBack();
  };
  window.addEventListener("keydown", onKey, true);
  return () => window.removeEventListener("keydown", onKey, true);
}
