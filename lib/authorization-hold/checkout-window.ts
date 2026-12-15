const HOLD_CHECKOUT_SLOT_MS = 30 * 60_000;

export function holdCheckoutWindow(nowMs: number): { slot: number; expiresAt: Date } {
  const slot = Math.floor(nowMs / HOLD_CHECKOUT_SLOT_MS);
  return { slot, expiresAt: new Date((slot + 3) * HOLD_CHECKOUT_SLOT_MS) };
}
