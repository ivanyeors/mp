# Star catch: how a round becomes a place on the leaderboard

How a **Round** of **Star catch** on the **Explore page** is started, finished, moved to a
**Customer** after sign-in, and read back as the **Leaderboard**. Why it works this way is
ADR 0071.

Terms follow `CONTEXT.md`. Written from the PRD (`.claude/PRD-star-catch/star-catch-prd.md`) and
the design (`.claude/PRD-star-catch/design/03-game-engineering.md`) on 2026-12-20, before the
code. Check it against `app/[lang]/explore/star-catch-actions.ts`, `lib/star-catch/` and the
`star_catch` migration once they land, and correct this page where they differ.

## The rule

The browser never sends a score or a name. It sends only where and when it tapped. Every total
is the server's replay of those taps against the seed the database drew.

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as Server action
  participant D as Database
  B->>A: startStarCatch(field, sim)
  A->>D: star_catch_start(owner, field, SIM_VERSION, deadline)
  D-->>A: run id, seed (drawn here), started_at
  A-->>B: run id, seed (sets mp_sc_guest for a new guest)
  Note over B: 1.5 s countdown, 60 s round,<br/>the same simulation draws the stars
  B->>A: finishStarCatch(run id, taps)
  A->>D: star_catch_run(run id, owner)
  A->>A: replay(seed, taps), plausibility flags
  A->>D: star_catch_finish(...): one UPDATE where status = 'open'
  A-->>B: the server's total, places or where a guest would rank
```

## Every step

| Step | Who calls | Writes | Refuses |
|---|---|---|---|
| **Start** | `startStarCatch` | a run row in `star_catch_runs`: owner (Customer id, or the SHA-256 of the guest cookie), a seed the database draws, field, sim version, `started_at` and `deadline_at` on the database clock | a stale sim version (`stale`); a start limit or three open rounds (`busy`); `star_catch_enabled` off (`off`) |
| **Finish** | `finishStarCatch` | the taps, their SHA-256, the total, the stats, the flags and `eligible`, once, in `star_catch_finish` | a run that is not the caller's, taps that are malformed, out of order, too close, too many, outside the field or later than the database clock allows (`rejected`); a run past its deadline (`expired`) |
| **Claim** | `claimStarCatchRuns`, after **Sign in**, on `/explore?stars=1` | `star_catch_claim`: a guest's finished rounds from the last 30 days get the Customer id, and the guest hash is cleared in the same `UPDATE`; open ones are deleted | signed out (`signed_out`); no rounds to move (`nothing`) |
| **Board** | `readStarCatchBoard` (this week or all time) | nothing: a query, `star_catch_board`, over each Customer's best eligible run, and the viewer line from `star_catch_viewer` | skips Customers with no first name, hidden ones (`star_catch_hidden`), blocked ones (`star_catch_blocks`) and any who is now Staff (by login) or an approved partner (by login, email or verified backup email) |
| **Staff board** | `getStarCatchFigures`, Analytics → Star catch (`lib/analytics/star-catch.ts`) | nothing: the top 100 of `star_catch_bests` this week and of all time, ranked as `star_catch_board` ranks (stardust, then the earlier finish, then the run id), names through `publicName`; and counts read from `star_catch_runs`, `star_catch_blocks` and `star_catch_hidden` (rounds, Customers and guests who played, rounds kept off the board) | a caller without the `analytics` permission (`Forbidden`, before any read); the Customer id of a row is sent only to Staff who also have `customers`; no Star catch functions or tables in the database (the tab says so, the other tabs are untouched) |
| **Name** | `saveStarCatchName({ first, last })`, the name step | `star_catch_set_name`: `first_name`, and `last_name` when one is given, only where the account has no usable one (empty, blank or an email) | past 30 calls in 10 minutes from one IP (`unavailable`, before any lookup); a name that breaks the rules below (`invalid`, checked on the input alone, before any lookup, and never counted against the Customer); signed out (`signed_out`); Staff or an approved partner (`not_customer`); a sixth valid save in 10 minutes per Customer (`unavailable`). The rules: letters of any script; combining marks of category Mn or Mc after a letter or mark, at most 3 Mn and at most 6 marks in a row, no enclosing marks (Me); one zero-width joiner or non-joiner right after a letter or mark (never first, never doubled, never after a space); single spaces, hyphens and the two apostrophes; no other default-ignorable code point (zero-width spaces, variation selectors, Hangul fillers, the byte order mark); at least one letter; a first name of 1 to 30 code points and a last name of 0 to 30 |
| **Hide** | `setStarCatchHidden({ hidden })` | `star_catch_set_hidden` for the caller's own Customer: a row in `star_catch_hidden`, or none | a choice that is not true or false (`rejected`); past 30 calls in 10 minutes from one IP (`unavailable`, before any lookup); signed out; Staff or an approved partner with no Customer row (`not_customer`); a 21st change in 10 minutes per Customer (`unavailable`). Anyone with a Customer row can always hide that row, whatever else they are. |

- **A repeat finish** with the same taps gets the stored result back; any other taps get
  `rejected`. Two finishes at once: the second waits on the row lock and then matches nothing.
  `star_catch_finish` works out the taps' SHA-256 and the time of the last tap from the taps it
  stores; neither is sent to it. It refuses a tap that is not a whole number.
- **One owner per call.** Every function that takes a Customer id and a guest key hash answers
  only when exactly one of them is given. A signed-in Customer acts as that Customer; their guest
  rounds reach them only through the claim. **Not a Customer** means Staff (an active
  `admin_users` row) or an approved partner (a `partner_users` row with `application_status =
  'approved'`, found as `loadPartnerRow` finds it, whatever the age of the sign-in); pending and
  rejected applicants are Customers. Such a caller plays under a guest key and is never moved onto the board: the
  result says `notCustomer: true` with no "would be" place, the board's `viewer` is
  `{ kind: "not_customer" }`, the claim moves nothing, and the name step answers
  `not_customer`. The hide still acts on their own Customer row when they have one. The page
  does not tell them so: their result shows the total, like anyone's. The board holds to the same
  rule in the data: `star_catch_bests`, and so the board, places, standings, the rival line and
  the "would be" place, leaves out any Customer whose login has an active `admin_users` row, or
  who matches an approved `partner_users` row by login, by email or by verified backup email
  (emails without case, as `is_partner_customer` matches them), however their rounds got there.
  These are inline `not exists` clauses, like the hidden and blocked ones.
- **The viewer line.** Every board reply carries `viewer`: `{ kind: "guest" }`,
  `{ kind: "customer", shownAs, hidden }` (so the page can say "You are hidden from the
  leaderboard." and offer "Show me on the leaderboard") or `{ kind: "not_customer" }`.
- **The name step** answers the name as the board shows it ("First L."), the Customer's place,
  best and the row above this week (from the board, `null` when not on it) and whether they are
  on the board at all (a hidden or blocked Customer is not). No action takes a customer id;
  the hide acts on the signed-in Customer only.
- **The result screen** reads `star_catch_standing` for the finished run: the owner's best before
  it (a claimed round counts from when it was claimed), the name they are shown by, whether this
  round counts on the board, their place and best this week and the row above, and where the
  total would stand (shown to a guest). A flagged round gets the same answer as a hidden one: no
  place.
- **Start limits.** The per-IP limit is checked first. A start that needs a new guest key is
  counted per IP (10 new keys in 10 minutes), since a key that does not exist yet has nothing to
  count; a known Customer or guest key is held to 12 starts in 10 minutes, 200 a day and three
  open rounds.
- **Names.** The name step holds a typed name to the rules in the table above. In SQL,
  `star_catch_clean_name` removes format characters (zero-width spaces, bidirectional marks, the
  byte order mark) and the Hangul fillers, makes no-break spaces plain spaces, and keeps a
  zero-width joiner or non-joiner only right after a letter or mark, before a stored name is
  shown, so a name made only of joiners, fillers, format characters and blanks is no usable name;
  a fullwidth or small at sign counts as an email.
- **Every shown name is guarded.** Other parts of the product write `first_name` too (the support
  chat sign-up, the customisation contact name), so every name that leaves the server (board
  rows, the rival line, `shownAs` in finish, claim, name and the viewer line) goes through
  `publicName` in `lib/star-catch/server.ts`: it keeps what the name rules allow, drops the rest,
  keeps the initial only if it is a letter, and shows "Star catcher" when no letter is left.
  The last initial is the first code point, in capitals: the preview fake uses JavaScript's
  `toUpperCase` and SQL uses the database locale's `upper`, so they may differ for a few letters
  (for example "ß"). The fake's `star_catch_set_name` mirrors the SQL; the stricter letter rules
  live in the action.
- **Flags are silent.** A flagged run is stored, scored and shown to its player, with
  `eligible = false`, and is never ranked. No reply says it was flagged.
- **Names are read at read time.** The board shows first name and last initial from
  `customers`, so a rename or a deletion shows at once. No run stores a name.
- **Audit.** `pnpm star-catch:audit` re-runs every stored run from (sim version, seed, taps) and
  reports any whose stored total differs. Each version replays with its own core: the current one
  in `lib/star-catch/`, or a frozen copy of an older one in `lib/star-catch/v<N>/` (version 1 since
  Star catch 2) that `determinism.check.ts` holds to the hash it shipped with. It reads `star_catch_runs` with the service role
  (`NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` from `.env.local`) and writes nothing;
  it checks each digest against its taps, prints one line per mismatch (the run id and what
  differs, never the taps or the owner), counts runs of a sim version the code no longer has, and
  exits 1 on any mismatch. `--from-json <file>` audits rows exported as a JSON array instead.

## Preview fixtures

`.claude/skills/preview/fixtures/star-catch.mjs` keeps the fake and these fixtures (its header
has the commands):

| Fixture | How the page gets it |
|---|---|
| A guest with a finished round (3,960, "would be 4th") | `--signed-out --cookie mp_sc_guest=<PREVIEW_GUEST_KEY>`; in Playwright, add that cookie to the context |
| A Customer with no first name | `--as sc-nameless@preview.local` |
| A Customer ranked 47th | `--scenario star-catch-crowded --as sc-47th@preview.local` |
| An empty week | `--scenario star-catch-empty-week` |

## Access

The tables have RLS on and no policy. Nothing is granted to `anon` or `authenticated`, and every
function is for `service_role` only. The actions use `supabaseAdmin()`. Every action returns
`unavailable` instead of throwing, so a missing table never breaks the page.

## Kept

- Open runs: until a day past their deadline, then deleted (`star_catch_sweep`).
- Guest runs and the `mp_sc_guest` cookie: 30 days.
- A Customer's runs: 35 days, then only their best eligible run per sim version.
- Not stored with a run: IP, user agent or name. `rate_limit_hits` holds the IP for at most a
  day, as for every limited route.

## Not connected

Star catch writes nothing to `points_ledger` and nothing to any money path. **Stardust** is not
**Points** (ADR 0071 (a)).
