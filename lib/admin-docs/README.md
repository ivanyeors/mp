# Admin Panel documentation

What Staff read at Admin Panel → Documentation, and in the guide card that
follows them from page to page.

## How it is laid out

- **One guide per sidebar page.** `pages/<slug>.ts` exports a `PageGuide`
  (`types.ts`). `pages/index.ts` lists them in the sidebar's order. The slug
  is the page's address without `/settings/`, slashes as hyphens
  (`slug.ts` names the two exceptions).
- **A guide always has the same parts**, in this order: what the page is for,
  a screenshot with numbered callouts (`tour`), the jobs people do there
  (`tasks`, each a few short steps), `goodToKnow`, and what to read next.
- **In-depth articles** (`guides.ts`, one file each) are the long reads that
  cross several pages. Each is filed under the page it belongs to with that
  guide's `articles`.
- A member sees a guide only when their role can open Documentation and the
  page it describes (`registry.ts`).

## Writing a guide

- Copy every button, tab, field and status from the screen exactly. Never
  guess a label: wrong documentation is worse than none.
- A task's title starts with a verb. A step is one action in one or two short
  sentences; the guide card shows one step at a time, so each must make sense
  alone. The first step usually opens the page and carries `go`.
- If a job needs an Edit permission, say so in the task's `needs`.
- Plain words, British spelling, no dashes as asides, no code words.

## Screenshots

A guide declares its screenshots beside the step they illustrate: the page,
what to click first (`clicks`), what to crop to (`crop`), and what to number
(`marks`, each found by its visible text, aria-label or placeholder).

```bash
pnpm docs:shots
```

takes them all on the preview skill's app (made-up data, no real keys) and
writes `shots/<id>.webp` and `shots.json`. It rewrites a picture only when its
screen changed, and fails, naming the guide, when a callout or a click finds
nothing. `pnpm docs:shots orders` takes one guide's.

Declare a screenshot only for a state the sample data reaches the same way
every time. A page that needs an outside service the preview does not have
(the Appointments calendar reads Google Calendar) gets no picture of that
part; a dialog in front of it can still be shown, with the known errors named
in `tolerate`.

A page that shows the time of day can sit a pixel from wrapping, so its
picture changes with the clock (the Agents header did at the usual 1280).
Give that screenshot a `width` with room to spare.

Change an Admin Panel screen and the session's Stop hook asks for this command
before it ends. `.github/workflows/docs-shots.yml` runs it monthly as a net.

## What the tests hold

`__tests__/page-guides.test.ts` fails when a sidebar page has no guide, a
guide's link or tab does not exist, a declared screenshot has not been taken,
or a picture is left that no guide shows.
