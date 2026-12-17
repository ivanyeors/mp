# 02 — Team hours and honest speed copy

**Issue:** not filed
**Type:** AFK
**Status:** not started
**Blocked by:** 01
**User stories:** 3
**Labels:** `enhancement`, `needs-triage`, `area:storefront`

## Goal

The chat stops promising "a real person" and "a few hours" everywhere, and says how fast the team
is right now, from Team hours. No AI exists yet: every chat is answered by the team, so this slice
ships on its own and is worth shipping first.

## Scope

**Team hours function** — new `lib/support/team-hours.ts`, pure:

```ts
teamHours(availability: WeeklyAvailability, now: Date): { open: boolean; nextOpening: string | null }
```

- Reads windows in Singapore time (UTC+8, no daylight saving): day index from
  `WEEKDAY_LABELS` order (Sunday = 0), `start`/`end` as `"HH:MM"`, end exclusive. Use
  `minutesOf()` (`lib/appointments/settings.ts:85`).
- `nextOpening` is the next window start within 7 days, as an ISO string, or `null` when the week
  has no windows. Formatting is the caller's ("today at 10am", "tomorrow at 10am",
  "Tue at 10am"), in a second pure function `nextOpeningLabel(iso, now)`.
- Takes `blockedRanges` (`appointments_blocked_ranges`) too: a time inside a blocked range is
  closed, and `nextOpening` skips windows inside one (owner, 2026-12-17). Test: a Tuesday window
  on a blocked Tuesday is closed and the next opening is Wednesday's.

**Where the page gets it.** `GET /api/support/chat` (`app/api/support/chat/route.ts:9`) already
runs on load for every visitor (`loadMe`, `components/support/use-support-chat.ts:105`). Add
`team: { open, nextOpening }` to both its signed-in and anonymous answers, from
`getAppointmentSettings()` (`lib/appointments/settings-store.ts:26`, cached 5 minutes with tag
`site-settings`). A settings read failure answers `team: null`, and the page shows the copy that
makes no time claim. Keep `team` on the `Me` state in `use-support-chat.ts`.

**Copy** (hardcoded English in the components, as today; read `docs/marketing-page/persona.md`):

| Where | Now | Inside Team hours | Outside | `team: null` |
|---|---|---|---|---|
| Launcher header, `support-chat-launcher.tsx:51` | "usually reply within a few hours" | "usually replies within a few minutes" | "back {nextOpening}" | "replies here in this chat" |
| Launcher lede, `support-chat-launcher.tsx:75` | "Your message goes straight to our team, and we reply right here." | "Your message goes straight to our team, and we reply right here." (unchanged) | same | same |
| Status line, `support-chat-parts.tsx:30` | "Sent · we usually reply within a few hours" | "Sent · the team usually replies within a few minutes" | "Sent · the team is back {nextOpening}" | "Sent" |
| Intro bubble, `support-chat-window.tsx:414` | "…Ask us anything — a real person replies here." | "Hi there 👋 You're chatting with the mpillow team. Ask us anything." | same | same |
| Sent note, `support-chat-window.tsx:437` | "We usually reply within a few hours, right here in this chat." | "We usually reply within a few minutes, right here in this chat." | "The team is back {nextOpening} and will reply right here in this chat." | "We'll reply right here in this chat." |
| WhatsApp card, `support-chat-launcher.tsx:149-150` | "Message our team there instead." | "Our team usually replies there within a few hours." | same | same |

`{nextOpening}` is `nextOpeningLabel()`. The AI variants of these lines arrive with slice 06,
which passes a flag through the same props; do not add them here.

## Acceptance criteria

- [ ] `lib/support/__tests__/team-hours.test.ts` covers, with the default availability (Sun, Tue to
      Sat, 10:00 to 19:00): inside a window; 18:59 open and 19:00 closed on the same day; between
      two windows on one day (a fixture with 10:00–13:00 and 14:00–19:00, at 13:30); Monday (closed
      all day) with `nextOpening` on Tuesday 10:00; a week with no windows giving `null`. Each `now`
      is written in UTC, so a version that reads UTC (Vercel's server time) instead of UTC+8 fails
      both ways: 02:30 UTC Tuesday is 10:30 SGT, open; 12:00 UTC Tuesday is 20:00 SGT, closed.
- [ ] A route test (beside `app/api/support/chat/__tests__/start-route.test.ts`) asserts the
      anonymous `GET` answers `team.open` and that a settings read error answers `team: null`, not
      a 500.
- [ ] `rg -n "a real person|within a few hours" components/support` prints only the WhatsApp card
      line.
- [ ] A render test in `components/support/support-chat-launcher.test.tsx` renders the launcher
      with `team.open` true and false and asserts "within a few minutes" appears only in the first
      and "back " only in the second.
- [ ] `preview` screenshots, desktop and phone: the launcher inside and outside Team hours, and a
      chat just after the first message (the sent note). Add `.claude/skills/preview/fixtures/support-chat.mjs`
      with an open chat owned by the preview Owner (`auth_user_id`), opened at
      `/support?chat=<id>#contact`; set Team hours through the fixture's `site_settings` rows.

## Build notes

- The header's "live" green dot (`BrandAvatar live`) stays; it means the chat is open, not that
  someone is online.
- Keep the copy in the components; there are no translation strings for the chat today.
- Lint allows React effects only in `hooks/` and `components/ui/`. `team` arrives with the
  existing `loadMe` call, so no new effect is needed; do not add one.
