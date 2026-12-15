# Slices

| # | Slice | Type | Blocked by | Money path |
| --- | --- | --- | --- | --- |
| 01 | Glossary, ADR and data-flow docs | AFK | — | no |
| 02 | Book without paying: one route, fee shown as due in person | AFK | — | yes |
| 03 | Staff see the fee to collect | AFK | 02 | yes (reads only) |
| 04 | Every customer-facing word about the fee | AFK | 02 | no |

02 runs first (01 beside it). 03 and 04 start from 02's branch and run together.
Shared files: `lib/i18n/messages/{types,en-US,zh-CN}.ts`. 02 owns `slides.bookAppointment.*` and
the confirmed page's strings; 04 owns every other string; 03 touches no customer i18n.
