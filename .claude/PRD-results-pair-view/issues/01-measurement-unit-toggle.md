# 01 — cm / inch toggle on a Result's customer details

Type: AFK · Blocked by: — · Files: `app/[lang]/settings/results/[id]/`

The customer-details card on `/settings/results/[id]` (Name … Acid reflux,
"Refresh suggestion") shows Shoulder length, Neck to back, Head to back and
Neck length in cm only.

## Build

- Move that card out of `result-detail-client.tsx` into its own component file
  beside it (the client is 2,100 lines; slice 03 edits the same file, so keep
  the change in the client to swapping the card for the component).
- Add a cm / in toggle in the card (the repo's existing segmented/toggle UI
  component; accessible name, 44px touch target on phone).
- In inches: the four labels read "(in)", the inputs show the stored cm value
  converted (1 in = 2.54 cm, at most 2 decimals, no trailing zeros), and what
  Staff type is inches. The draft and what Save sends stay cm, exactly as today.
- A value Staff did not edit must not drift: toggling cm → in → cm, or saving
  while in inches without touching a field, sends the original cm string
  unchanged. Empty and non-numeric values pass through untouched.
- The choice persists per browser (localStorage) through a hook in `hooks/`
  (lint forbids effects elsewhere); reuse an existing storage hook if there is
  one. First render must not mismatch on hydration.
- The pure conversion lives in `lib/` with a `*.test.ts`.

## Acceptance

1. Conversion test: 41 cm ↔ 16.14 in; an untouched value round-trips to the
   identical string; "", "abc" pass through; an inch entry of 16 stores 40.64.
2. Toggle renders and switches labels and values (component test or preview).
3. Preview screenshots, desktop and phone, of a Result page in cm and in
   inches (`.claude/skills/preview/SKILL.md`).
4. `pnpm lint` clean on touched files, `eslint-suppressions.json` not grown;
   existing tests in `app/[lang]/settings/results/__tests__` pass.
