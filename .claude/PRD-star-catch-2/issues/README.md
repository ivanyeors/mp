# Star catch 2: slices

Each slice on its own branch `prd/star-catch-2/<NN>-<slug>`, in its own commits, then all of them
in one pull request from `claude/amazing-allen-9kh46u`.

- **Wave 1:** 01 (`lib/star-catch/` core, the star drawing), 02 (the card, the store's phases) and
  04 (`app/[lang]/settings/analytics/`) in parallel.
- **Wave 2:** 03 on top of 01, and 05 on top of 02, in parallel.

## Every slice

- Read the PRD, this slice, and what it points to. The Star catch PRD and its `design/` folder
  describe the game as built.
- Every acceptance criterion has a check that would fail the plausible wrong version: a
  `*.test.ts`, a `*.check.ts`, or for anything a person sees, preview screenshots at 1440x900 and
  390x844 that you read and fix.
- Use the preview ports your brief gives you, and stop only what you started.
- Return the commands you ran and their real output.
