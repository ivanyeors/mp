---
paths:
  - "supabase/migrations/**"
---

# Migrations

- Before changing a table or the meaning of a column, check every code path
  that writes it in `graphify-out/DATA_LAYER.md` ("Written by").
- Name domain concepts with the terms in `CONTEXT.md`; the wrong term
  produces the wrong schema.
