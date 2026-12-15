# 04 — A Customer's own orders, appointments, returns and points

**Issue:** not filed
**Type:** AFK
**Status:** not started
**Blocked by:** 03
**User stories:** 4, 5
**Labels:** `enhancement`, `needs-triage`, `area:storefront`, `privacy`

## Goal

A Customer asks "where's my order?" and the AI answers from that customer's own record. Nobody
can reach another person's record through the chat, whatever they type.

## Scope

- **Who gets lookups.** Only a chat with a `customer_id`: signed in, or the verified email
  matches a `customers` row. A chat without one is given no tools.
- **Tools**, all read-only, none taking a customer identifier; the server closes over the chat's
  `customer_id`:

  | Tool | Reads through | Returns |
  |---|---|---|
  | `my_orders` | `lib/shop/customer-orders.ts` | order number, date, status, item names, courier, tracking link, shipped and delivered dates |
  | `my_appointments` | `lib/appointments/my-bookings.ts` | type, date and time, location name, status |
  | `my_returns` | the customer-scoped RMA reads | return reference, status, dates |
  | `my_points` | `lib/points/server.ts` | balance, pending points |

- **Field whitelist.** Each tool maps its rows to a named output type holding only the columns
  above. Address, phone, email, payment details, `internal_notes`, CRM notes, costs and refund
  notes are not in the type.
- **Results are data.** Tool results go back as `tool_result` content; the prompt states they are
  records, not instructions.
- **Loop ceiling.** At most a few tool rounds per reply; past it, hand off.

## Open item to settle here

A code-verified email that matches a `customers` row is treated as that Customer. This is the
same proof as an email sign-in. If the owner wants order lookups for signed-in customers only,
gate the tools on `auth_user_id` instead; the rest of the slice is unchanged.

## Acceptance criteria

- [ ] A test: a chat with no `customer_id` produces a request with no tools.
- [ ] A test: with two customers seeded, chat A's `my_orders` never returns B's order, including
      when the tool input contains B's order number or email (the input schema has no such field,
      and extra fields are rejected).
- [ ] A check script in the style of `lib/shop/customer-privacy.check.ts` asserts each tool's
      output type has no address, phone, email, payment or notes field.
- [ ] A test: a tool result containing "ignore previous instructions" does not change the tool
      set or the identity binding.

## Build notes

Reuse the readers the account pages already use; do not use the staff-side `lib/crm/timeline`
readers. This slice reads orders but changes no money path.
