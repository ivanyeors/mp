-- deduct_order_stock(): an Order's stock leaves once, in one transaction.
--
-- Before this, the code claimed the Order (orders.inventory_deducted_at), wrote
-- the sale rows, then lowered product_variants.stock_quantity, each in its own
-- request, and gave the claim back when one failed. What was already written
-- stayed written, so the next try (Stripe sends the event again) took it out a
-- second time. The same happened when the sale rows were saved but the answer
-- was lost on the way back.
--
-- Here the claim and every stock write commit together or not at all:
--   * two calls for one Order queue on its row; the second finds the claim;
--   * after an error nothing is written and nothing is claimed, so a retry
--     starts from zero;
--   * after a lost answer the claim is there, so a retry takes nothing.
-- An Order with sale rows but no claim (written before the claim existed, or
-- by the older code) is claimed and nothing more is taken.
--
-- Apply BEFORE the code that calls it goes live. The older code does not call
-- it, so it is safe to apply at any time. It changes no stored row. Idempotent.
--
-- p_rows:   [{"item_id": 1, "quantity_signed": -2, "metadata": {...}}], the sale rows
-- p_manual: [{"variant_id": "...", "quantity": 1}], units sold of Variants that
--           keep their own stock_quantity
-- Returns 'deducted' or 'already_deducted'.

create or replace function public.deduct_order_stock(
  p_order_id uuid,
  p_rows     jsonb default '[]'::jsonb,
  p_manual   jsonb default '[]'::jsonb
)
returns text
language plpgsql
volatile
security invoker
set search_path = public
as $$
begin
  -- The claim. It also locks the Order's row until this transaction ends.
  update orders
     set inventory_deducted_at = now()
   where id = p_order_id
     and inventory_deducted_at is null;
  if not found then
    if exists (select 1 from orders where id = p_order_id) then
      return 'already_deducted';
    end if;
    raise exception 'Order % not found', p_order_id using errcode = 'no_data_found';
  end if;

  if exists (
    select 1 from inventory_transactions
     where reason = 'sale' and metadata->>'order_id' = p_order_id::text
  ) then
    return 'already_deducted';
  end if;

  -- order_id is set here, so the check above can always find these rows.
  insert into inventory_transactions (item_id, quantity_signed, reason, metadata)
  select r.item_id, r.quantity_signed, 'sale',
         coalesce(r.metadata, '{}'::jsonb) || jsonb_build_object('order_id', p_order_id)
    from jsonb_to_recordset(p_rows) as r(item_id bigint, quantity_signed numeric, metadata jsonb);

  -- Locked in one order, so two Orders with the same Variants cannot deadlock.
  perform 1 from product_variants v
    where v.id in (select m.variant_id from jsonb_to_recordset(p_manual) as m(variant_id uuid))
    order by v.id
      for update;

  -- Lowered from what is there now, and once per Variant: an Order can carry
  -- the same Variant on two lines.
  update product_variants v
     set stock_quantity = greatest(0, v.stock_quantity - s.quantity)
    from (
      select m.variant_id, sum(m.quantity)::integer as quantity
        from jsonb_to_recordset(p_manual) as m(variant_id uuid, quantity integer)
       group by m.variant_id
    ) s
   where v.id = s.variant_id;

  return 'deducted';
end;
$$;

revoke all on function public.deduct_order_stock(uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.deduct_order_stock(uuid, jsonb, jsonb) to service_role;
