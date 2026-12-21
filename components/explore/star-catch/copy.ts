import type { StarCatchError } from "@/lib/star-catch/store";

export const n = (v: number) => v.toLocaleString("en-SG");

export const clock = (seconds: number) => {
  const s = Math.max(0, seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

export function ordinal(v: number): string {
  const tens = v % 100;
  const ones = v % 10;
  const suffix = tens >= 11 && tens <= 13 ? "th" : ones === 1 ? "st" : ones === 2 ? "nd" : ones === 3 ? "rd" : "th";
  return `${n(v)}${suffix}`;
}

export const stop = (name: string) => (/[.!?]$/u.test(name) ? "" : ".");

export const COPY = {
  sheepButton: "Say hello to the sheep",
  invite: {
    title: "Star catch",
    body: "Help the sheep catch falling stars. One round takes 60 seconds.",
    best: (v: number) => `Your best: ${n(v)} stardust`,
    start: "Start",
    howto: "How to play",
    board: "Leaderboard",
    close: "Close",
    sr: "Star catch is played by tapping or clicking. How to play and the leaderboard are open to everyone.",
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
    turquoise: (v: number) => `Turquoise star +${n(v)}`,
    turquoiseTap: (v: number) => `+${n(v)}`,
    turquoiseCount: (hits: number, of: number) => `${n(hits)}/${n(of)}`,
  },
  finish: { counting: "Counting your stardust" },
  result: {
    eyebrow: "Round over",
    eyebrowPlaced: "Your stardust is on the leaderboard",
    total: (v: number) => `${n(v)} stardust`,
    best: "A new personal best!",
    first: "Your first round. This is the one to beat.",
    short: (gap: number, best: number) => `${n(gap)} short of your best of ${n(best)}.`,
    zero: "The stars were quick tonight. Tap one as it falls and it is yours.",
    stars: "Stars",
    gold: "Gold stars",
    rainbow: "Rainbow stars",
    turquoise: "Turquoise stars",
    turquoiseOf: (a: number, b: number, taps: number) => `${n(a)} of ${n(b)}, ${n(taps)} ${taps === 1 ? "tap" : "taps"}`,
    of: (a: number, b: number) => `${n(a)} of ${n(b)}`,
    combo: "Best combo",
    inARow: (v: number) => `${n(v)} in a row`,
    steady: "Steady aim",
    sweep: "Rainbow sweep",
    plus: (v: number) => `+${n(v)}`,
    awayOne: (loss: number) => `1 rainbow star got away, and about ${n(loss)} stardust with it.`,
    awayMany: (count: number, loss: number) => `${n(count)} rainbow stars got away, and about ${n(loss)} stardust with them.`,
    sweepLine: "All 4 rainbow stars caught.",
    rank: (place: number) => `${ordinal(place)} this week.`,
    top20: (place: number) => `${ordinal(place)} this week, in the top 20.`,
    second: "2nd this week. One name above you.",
    third: "3rd this week. Two names above you.",
    lead: "You lead the leaderboard this week.",
    rival: (gap: number) => `${n(gap)} more stardust passes`,
    rivalBest: (gap: number) => `${n(gap)} more than your best passes`,
    shown: "Shown as",
    addName: "Add your name to join the leaderboard",
    notCustomer: "Staff and partner accounts are not on the leaderboard.",
    again: "Play again",
    board: "Leaderboard",
    close: "Close",
  },
  guest: {
    title: (v: number) => `Put ${n(v)} stardust on the leaderboard`,
    body: (place: number) =>
      `That round would be ${ordinal(place)} this week. Sign in or create your account to save it under your name. You will be shown by your first name and the first letter of your last name.`,
    submit: "Email me a sign-in code",
    tip: "Tip: enter the 6-digit code on this screen, so this round comes with you.",
    kept: "This round is kept on this browser for 30 days.",
  },
  claim: {
    working: "Placing your stardust",
    lower: (v: number) => `Your account already has a better round: ${n(v)} stardust.`,
  },
  board: {
    title: "Leaderboard",
    desc: "Best round per player.",
    week: "This week",
    all: "All time",
    cols: { place: "Place", name: "Name", stardust: "Stardust" },
    you: "(You)",
    pinned: "You,",
    noteWeek: "A new week starts every Monday at 00:00, Singapore time.",
    emptyWeek: "No one is on the leaderboard yet this week. The first round takes the top place.",
    emptyAll: "No one is on the leaderboard yet. The first round takes the top place.",
    guest: (best: number, place: number) => `Your best: ${n(best)} stardust. Sign in to take ${ordinal(place)} place.`,
    noRound: "Play a round to join the leaderboard.",
    hidden: "You are hidden from the leaderboard.",
    hide: "Hide me from the leaderboard",
    show: "Show me on the leaderboard",
    hideFailed: "That did not save. Try again.",
    failed: "The leaderboard did not load.",
    loading: "Loading the leaderboard",
    play: "Play",
    playAgain: "Play again",
    back: "Back",
  },
  name: {
    title: "What name goes on the leaderboard?",
    body: "We show your first name and the first letter of your last name. This also saves the name to your account.",
    first: "First name",
    last: "Last name",
    shown: "Shown as",
    save: "Save and join the leaderboard",
    skip: "Not now",
    invalid: "A name can hold letters, spaces, hyphens and apostrophes, up to 30. Try typing it again.",
    failed: "That did not save. Try again.",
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
    turquoise: (v: number) => `Turquoise star caught. ${n(v)} stardust.`,
    turquoiseAway: (taps: number) =>
      taps > 0 ? `The turquoise star got away after ${n(taps)} ${taps === 1 ? "tap" : "taps"}. You keep its stardust.` : "A turquoise star got away.",
    time: "Time. Counting your stardust.",
  },
} as const;

export const ERRORS: Record<StarCatchError, { title: string; body: string; action: "retry" | "again" | null }> = {
  start: { title: "The round could not start.", body: "Check your connection and try again.", action: "retry" },
  off: { title: "The stars are not out right now.", body: "Come back a little later.", action: null },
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
