-- A line discount Staff give in the Create order dialog: dollars or a share
-- off one line of a Staff order, 100% making it free.
--
-- order_items.discount_amount is what came off this line, in the order's
-- currency. unit_price and total_price stay the list price. The order's
-- discount_amount holds the line discounts plus any code's, so Stripe, tax,
-- totals, margins and Points read the money as before. Refunds read this
-- column so a free line is never refunded and a discounted one gets back only
-- what was paid for it (lib/ecommerce/admin-refund.ts, lib/rma/refund.ts).
--
-- Existing rows read 0: nothing came off a line before this. Adding a column
-- with a constant default rewrites no row.
--
-- The signed-in customer reads it for their own order lines, as they read
-- total_price (20261020101000_customer_notes_and_column_grants.sql).

alter table public.order_items
  add column if not exists discount_amount numeric(12,2) not null default 0;

alter table public.order_items drop constraint if exists order_items_discount_amount_check;
alter table public.order_items
  add constraint order_items_discount_amount_check
  check (discount_amount >= 0 and discount_amount <= total_price);

comment on column public.order_items.discount_amount is
  'What Staff took off this line (dollars). total_price is before it; orders.discount_amount includes it.';

grant select (discount_amount) on public.order_items to authenticated;
