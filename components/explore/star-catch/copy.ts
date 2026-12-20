import type { StarCatchError } from "@/lib/star-catch/store";

export const n = (v: number) => v.toLocaleString("en-SG");

export const clock = (seconds: number) => {
  const s = Math.max(0, seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

export const COPY = {
  sheepButton: "Say hello to the sheep",
  invite: {
    title: "Star catch",
    body: "Help the sheep catch falling stars. One round takes 60 seconds.",
    best: (v: number) => `Your best: ${n(v)} stardust`,
    start: "Start",
    howto: "How to play",
    close: "Close",
    sr: "Star catch is played by tapping or clicking. How to play is open to everyone.",
    upright: "Turn your phone upright to play",
  },
  howto: {
    title: "How to play",
    lines: [
      "Tap or click a falling star to catch it.",
      "Catches in a row build a combo, up to ×5 stardust.",
      "A tap on empty sky drops the combo one step.",
      "You have 60 seconds. Stars that fall past cost nothing.",
    ],
    star: "Star. 10 stardust. Plenty of them.",
    gold: "Gold star. 50 stardust, and the combo jumps a step. Rare.",
    rainbow: "Rainbow shooting star. 150 stardust, then every catch counts double for 6 seconds. Fast. Four a round.",
    back: "Back",
    start: "Start",
  },
  start: { ready: "Ready", go: "Catch the stars" },
  round: { turnBack: "Turn your phone back to keep playing" },
  hud: {
    stardust: "Stardust",
    best: (v: number) => `Best ${n(v)}`,
    newBest: "New best",
    time: "Time left",
    combo: (m: number) => `Combo ×${m}`,
    rush: "Rainbow rush ×2",
    leave: "Leave the round",
    leaveArmed: "Press again to leave",
    field: "Star catch, round in progress",
  },
  call: {
    catch: (v: number) => `+${n(v)}`,
    gold: (v: number) => `Gold star +${n(v)}`,
    rainbow: (v: number) => `Rainbow rush +${n(v)}`,
    combo: (m: number) => `Combo ×${m}`,
    comboTop: "Full combo ×5",
    near: "So close",
    away: "Got away",
  },
  finish: { counting: "Counting your stardust" },
  result: {
    eyebrow: "Round over",
    total: (v: number) => `${n(v)} stardust`,
    best: "A new personal best!",
    first: "Your first round. This is the one to beat.",
    short: (gap: number, best: number) => `${n(gap)} short of your best of ${n(best)}.`,
    zero: "The stars were quick tonight. Tap one as it falls and it is yours.",
    stars: "Stars",
    gold: "Gold stars",
    rainbow: "Rainbow stars",
    of: (a: number, b: number) => `${n(a)} of ${n(b)}`,
    combo: "Best combo",
    inARow: (v: number) => `${n(v)} in a row`,
    steady: "Steady aim",
    sweep: "Rainbow sweep",
    plus: (v: number) => `+${n(v)}`,
    awayOne: (loss: number) => `1 rainbow star got away, and about ${n(loss)} stardust with it.`,
    awayMany: (count: number, loss: number) => `${n(count)} rainbow stars got away, and about ${n(loss)} stardust with them.`,
    sweepLine: "All 4 rainbow stars caught.",
    again: "Play again",
    close: "Close",
  },
  error: {
    retry: "Try again",
    again: "Play again",
    close: "Back to the view",
  },
  live: {
    starting: "Star catch is starting. 60 seconds.",
    half: (v: number) => `30 seconds left. ${n(v)} stardust.`,
    ten: "10 seconds left.",
    rush: "Rainbow rush.",
    away: "A rainbow star got away.",
    time: "Time. Counting your stardust.",
  },
} as const;

export const ERRORS: Record<StarCatchError, { title: string; body: string; action: "retry" | "again" | null }> = {
  start: { title: "The round could not start.", body: "Check your connection and try again.", action: "retry" },
  off: { title: "The round could not start.", body: "Check your connection and try again.", action: null },
  rest: { title: "Time for a short rest.", body: "That was a lot of rounds in a row. Try again in a few minutes.", action: "retry" },
  stale: { title: "The round could not start.", body: "This page is out of date. Try again to load the latest.", action: "retry" },
  save: { title: "Your stardust is not saved yet.", body: "The round is still on this screen. Check your connection and try again.", action: "retry" },
  "save-gone": { title: "This round can no longer be saved.", body: "Too much time went by. Your next round saves as usual.", action: "again" },
  refused: {
    title: "That round could not be counted.",
    body: "Something did not add up on our side, so it is not on the leaderboard. Your next round starts fresh.",
    action: "again",
  },
  claim: { title: "Your round is not on your account yet.", body: "It is still kept on this browser. Try again.", action: "retry" },
};
