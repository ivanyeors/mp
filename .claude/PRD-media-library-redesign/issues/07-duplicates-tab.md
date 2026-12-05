# Slice 07 — Duplicates tab: find, compare, keep one, merge the rest

Type: AFK
Parent: `.claude/PRD-media-library-redesign/media-library-redesign-prd.md` (HMW 5, 6)
Blocked by: 01 (shell tabs), 02 (fingerprint scan, groups and merge APIs)

## What to build

Owns `duplicates/duplicates-tab.tsx` and its parts; adds the tab to `media-page.tsx`.

- Tab **Duplicates** with a count badge (number of groups) beside Library, at
  `?tab=duplicates`.
- **Scan**: when `unscanned > 0`, a card "12 images haven't been checked yet" with **Check
  now**, which calls `POST /api/media-assets/fingerprint` until `remaining` is 0, showing
  "Checked 25 of 120"; the groups refresh at the end. It can be left and resumed.
- **Groups**, Same file first, then Looks alike. Each group is a row of cards side by side:
  thumbnail (click for a larger view), name, dimensions, size, uses ("3 uses" links to the
  detail sheet's Used in), folder, added date. A radio picks the one to keep, starting at the
  suggested keeper with a "Suggested" tag. Each other card has a checkbox (checked) for
  "merge into the kept one".
  - Looks alike groups say "These look alike. Check they're the same picture before you
    merge: colours aren't compared." and their checkboxes start unchecked.
- **Merge** button: "Merge 2 into "Hero.webp"" → confirm listing what happens: uses move to
  the kept file, tags combine, the others are deleted permanently. Then the result per file:
  merged, or kept (with the reason: "used by an email campaign", listing it), or failed (the
  error).
- **Not duplicates**: hides a group for this browser (`localStorage`, keyed by the sorted
  ids), with "Show hidden (2)" to bring them back. `ponytail:` per-browser, upgrade is a
  stored dismissal.
- **Empty**: "No duplicates found" with when the last check ran in this session.
- Phone: each group stacks its cards two across; the Merge button sits under the group.

## Acceptance criteria

- [ ] Component test: a same-file group pre-selects the suggested keeper and checks the
      others; Merge sends `{ keeperId, duplicateIds }` with only the checked ones.
- [ ] Component test: a looks-alike group starts with nothing checked and Merge disabled.
- [ ] Component test: a `kept` result shows the reason and the file stays in the group.
- [ ] Component test: Check now calls the scan until `remaining` is 0 and shows progress.
- [ ] Not duplicates hides the group, survives a reload, and Show hidden brings it back.
- [ ] Screenshots on sample data (`fixtures/media-duplicates.mjs` from slice 02): the tab
      with a same-file and a looks-alike group, the merge confirm, a merge result (desktop
      light + dark, phone).

## Checks

```bash
pnpm test app/\[lang\]/settings/media
.claude/skills/preview/preview shoot "/settings/media?tab=duplicates"
```
