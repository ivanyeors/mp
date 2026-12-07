# Live behaviour before the fix (www.mpillow.com, 6 Dec 2026)

Recorded with `curl -sI` from a cloud session. Vercel's Security Checkpoint
answered several requests from this network with a 403 challenge
(`x-vercel-mitigated: challenge`), so rows marked "challenged" could not be
read here. Verified crawlers such as Googlebot are not challenged.

| Request | Status | Location |
|---|---|---|
| `http://mpillow.com/` | 308 | `https://mpillow.com/` |
| `https://mpillow.com/` | challenged | |
| `https://www.mpillow.com/` | 307 | `/en-US/explore` |
| `https://www.mpillow.com/en-US` | 307 | `/en-US/explore` |
| `https://www.mpillow.com/en-us` | 307 | `/en-US/en-us` (then 404) |
| `https://custom.mpillow.com/` | 301 | `https://www.mpillow.com/` |
| `https://www.mpillow.com/this-page-does-not-exist-123` | 307 | `/en-US/this-page-does-not-exist-123` |
| `https://www.mpillow.com/en-US/this-page-does-not-exist-123` | challenged | |
| `https://www.mpillow.com/products/voucher?variant=123` | challenged | |
| `https://www.mpillow.com/robots.txt` | 200 on the first read, challenged on later ones | content as `app/robots.ts` on main: disallowed `/*/mp-basic` and `/*/appointments?type=readjustment` |
| `https://www.mpillow.com/en-US/shop` (Googlebot user agent) | 200 | one `<h1>` in the server HTML |

After the fix, `scripts/seo/verify.mjs` records the same addresses; see
`docs/seo/reports/`.
