import type { OverlayFit } from "./overlays";

export function overlayFrame(
  fit: OverlayFit | null | undefined,
  viewW = 664,
  viewH = 374,
): { x: number; y: number; width: number; height: number } {
  const scale = fit?.scale ?? 1;
  const width = viewW * scale;
  const height = viewH * scale;
  return {
    x: (viewW - width) / 2 + (fit?.x ?? 0),
    y: (viewH - height) / 2 + (fit?.y ?? 0),
    width,
    height,
  };
}
