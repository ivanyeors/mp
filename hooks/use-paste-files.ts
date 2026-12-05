"use client";

import { useEffect, useEffectEvent } from "react";

const KEEPS_PASTE = 'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="dialog"], [role="alertdialog"]';

function keepsPaste(node: EventTarget | null): boolean {
  if (!(node instanceof Element)) return false;
  return node.closest(KEEPS_PASTE) != null || (node instanceof HTMLElement && node.isContentEditable);
}

export function usePasteFiles(enabled: boolean, onFiles: (files: File[]) => void) {
  const onPaste = useEffectEvent((event: ClipboardEvent) => {
    if (event.defaultPrevented || keepsPaste(event.target) || keepsPaste(document.activeElement)) return;
    const images = Array.from(event.clipboardData?.files ?? []).filter((file) => file.type.startsWith("image/"));
    if (images.length === 0) return;
    event.preventDefault();
    onFiles(images);
  });

  useEffect(() => {
    if (!enabled) return;
    const listener = (event: ClipboardEvent) => onPaste(event);
    document.addEventListener("paste", listener);
    return () => document.removeEventListener("paste", listener);
  }, [enabled]);
}
