import type { Round } from "./round";

export const FLAG_DEAD_CENTRE = 1;
export const FLAG_INSTANT = 2;
export const FLAG_METRONOME = 4;

const CENTRE_MIN_CATCHES = 15;
const CENTRE_D2 = 9;
const CENTRE_SHARE_PCT = 80;
const INSTANT_MS = 120;
const INSTANT_MIN = 5;
const LOOKBACK_MS = 400;
const LOOKBACK_REACH = 250;
const METRONOME_MIN_TAPS = 40;
const METRONOME_MAX_GAPS = 3;

export function plausibilityFlags(round: Round, taps: readonly number[]): number {
  let flags = 0;
  const catches = round.events.filter((e) => e.type === "catch");

  const firsts = catches.filter((e) => e.hits === 1);
  const centred = firsts.filter((e) => e.d2 <= CENTRE_D2).length;
  if (firsts.length >= CENTRE_MIN_CATCHES && centred * 100 >= CENTRE_SHARE_PCT * firsts.length) flags |= FLAG_DEAD_CENTRE;

  let instant = 0;
  for (const c of catches) {
    const star = round.stars[c.star];
    if (c.t - (star.spawnMs - round.rules.kinds[star.kind].cueMs) >= INSTANT_MS) continue;
    const i = c.tap * 3;
    const x = taps[i + 1];
    const y = taps[i + 2];
    let aimed = false;
    for (let j = i - 3; j >= 0 && c.t - taps[j] <= LOOKBACK_MS; j -= 3) {
      const dx = taps[j + 1] - x;
      const dy = taps[j + 2] - y;
      if (dx * dx + dy * dy <= LOOKBACK_REACH * LOOKBACK_REACH) {
        aimed = true;
        break;
      }
    }
    if (!aimed) instant += 1;
  }
  if (instant >= INSTANT_MIN) flags |= FLAG_INSTANT;

  const count = taps.length / 3;
  if (count >= METRONOME_MIN_TAPS) {
    const gaps = new Set<number>();
    for (let i = 3; i < taps.length && gaps.size <= METRONOME_MAX_GAPS; i += 3) gaps.add(taps[i] - taps[i - 3]);
    if (gaps.size <= METRONOME_MAX_GAPS) flags |= FLAG_METRONOME;
  }
  return flags;
}
