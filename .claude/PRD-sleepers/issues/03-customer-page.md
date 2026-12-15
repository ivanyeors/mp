# 03 — Customer page: a Pillow card per person, Name on the link, fittings assigned

**Issue:** not filed
**Type:** AFK
**Status:** specified, not started
**Blocked by:** 02
**Labels:** `enhancement`, `area:admin`

## Goal

On `/settings/customers/[id]`, Pillow and fittings tab, Staff see every pillow and bolster on the
account under the person it is for, and can say whose a pillow or a fitting is.

## What to build

- One Pillow card per person: the account holder's first, titled with their name, then one per
  Sleeper. Each has its own Change pillow, Re-adjust and Download PDF. A Customer with no
  Sleepers sees the one card they see today.
- **Link a pillow** dialog: a **Name** field above Size. It lists the account holder and the
  account's Sleepers, and *Someone new* opens a text field ("Name or nickname"). The dialog's
  description says "this person" where it says "this customer".
- The Re-adjust draft key carries the Sleeper, so two people's drafts do not overwrite each
  other.
- Each bought pillow and bolster shows *For <name>* with a control to change it
  (`answered_by = 'staff'`). One the Customer removed says
  "removed by the customer" beside the name. Bolsters are a plain list under the person: name, size, order.
- Fittings card: each Fitting record shows who it is for and can be assigned to a person. The
  form's `name_on_form` is offered first when it matches a Sleeper.
- Rename a Sleeper; remove one with nothing tied to it.
- All writes under `customers-edit`, each with an Audit Log entry.
- The Pillow guide PDF names the person it is for.

## Acceptance criteria

- [ ] Route tests: linking a pillow to a Sleeper leaves the buyer's link untouched; a Sleeper of
      another Customer is refused; a caller without `customers-edit` is refused.
- [ ] A Sleeper with a pillow cannot be removed; the answer says why.
- [ ] `preview shoot` of a sample Customer with two Sleepers, desktop and phone, read and sent
      to the owner. The sample data gains such a Customer.
- [ ] A Customer with no Sleepers looks as it does today (screenshot compared).
