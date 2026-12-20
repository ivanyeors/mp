---
paths:
  - "lib/i18n/**"
  - "components/sections/**"
  - "components/marketing/**"
  - "components/product-sections/**"
  - "lib/product-slide-sections/**"
  - "lib/landing-sections.ts"
  - "lib/seo/**"
---

# Storefront copy

- Write to the personas and copy rules in `docs/marketing-page/persona.md`:
  lead with customisation and cervical fit. The claims a product may not make
  are `lib/claims.ts`; `pnpm checks lib/claims.check.ts` fails on any of them
  in the message files.
- Sections and slide-ins follow `docs/marketing-page/sections.md` and
  `product-slide-sections.md`.
