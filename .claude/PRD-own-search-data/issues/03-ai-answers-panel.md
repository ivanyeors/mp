# Slice 03 — AI answers panel

Type: AFK
Parent: PRD `own-search-data`
Triage: needs-triage
Blocked by: 02

## What to build

In Analytics → Traffic & search, the existing "AI answers" panel (`AiAnswersPanel`) gains, above the
Google and Bing CSV charts:

- One tile per engine and "All engines": **citations** and **cited pages** for the range (the shape of
  Ahrefs' `ai-responses-count`), plus **AI answer share** and **mention share** with the change on the
  previous range. Engines not set up show "Not set up", not 0.
- A share trend (4-week rolling, with the interval band), annotations as on the other SEO charts.
- "Who gets cited instead": the top competitor domains in answers that do not cite us.
- A per-question grid: question × engine, how many of the last runs cited us; click opens the latest answer
  and its citations.
- The question list (add, edit, pause), as for tracked searches; the competitor list from slice 01.
- A caption that says these are our questions asked through each engine's API from Singapore, and that the
  consumer apps can answer differently.

## Acceptance criteria

- [ ] Unit: one answer citing us five times counts 5 citations, 1 cited answer, and the share counts it once
- [ ] Unit: the rolling share and interval over a fixture of 4 weeks match a hand-computed value
- [ ] An engine with no key renders "Not set up"; an engine with keys but no answers yet renders "No answers yet"
- [ ] Preview screenshots (desktop and phone) of the panel on sample data, read and sent to the owner
