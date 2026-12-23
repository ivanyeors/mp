-- deduct_order_stock(): an altered filling is made from its base when it is used.
--
-- An altered filling (6D Fold, 6D Home) is a plain pouch someone has reshaped,
-- and items.alteration_of_item_id names that plain pouch, its base. A sale took
-- the altered filling's own count and nothing else, so one nobody had stocked
-- in went below zero while its base stayed too high (ADR 0076).
--
-- Now the sale takes the altered filling's own count first, and what is missing
-- is made from the base in the same transaction. The sale row stays on the
-- altered Item, for every piece sold. Beside it go two 'assemble' rows, +k on
-- the altered Item and -k on its base, the rows Stock in already writes, with
-- metadata.made_when_used. On hand stays the plain sum of the ledger.
--   * k = least(taken by this Order, greatest(0, -(own count after its sale rows))).
--     A count already below zero before this Order is not repaired by it.
--   * One base pouch per piece. A base that is itself altered is not followed.
--   * Two Orders for one altered filling queue on a lock, so only one of them
--     gets the last ready-made pouch.
--   * The base may go below zero. A paid Order's sale is never refused.
-- lib/inventory/alteration-stock.ts (drawOnBases) is the same rule in the code;
-- scripts/check-deduct-order-stock-sql.sh holds the two together.
--
-- The claim, the sale rows and the Variants' own counts are as in
-- 20261223100000_deduct_order_stock.sql: all of it is written or none of it.
-- "Already has sale rows" reads reason 'sale' only, so the new rows never
-- count as a sale.
--
-- Same arguments, answers and grants, no new column, and no stored row is
-- changed. Safe to apply before the code, and it must be: the new checks let a
-- pillow through on its base's count. Idempotent.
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
declare
  v_altered bigint[];
  v_item_id bigint;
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

  v_altered := array(
    select distinct i.id
      from jsonb_to_recordset(p_rows) as r(item_id bigint)
      join items i on i.id = r.item_id
      join items b on b.id = i.alteration_of_item_id
     where i.category = 'filling'
     order by i.id
  );

  -- One at a time in Item order, so two Orders cannot deadlock. The counts are
  -- read by the next statement, which sees what an Order we waited for saved.
  foreach v_item_id in array v_altered loop
    perform pg_advisory_xact_lock(hashtext('altered_filling'), v_item_id::integer);
  end loop;

  -- One statement, so every count is read before any conversion is written.
  with used as (
    select i.id as item_id, i.alteration_of_item_id as base_id, -sum(r.quantity_signed) as taken
      from jsonb_to_recordset(p_rows) as r(item_id bigint, quantity_signed numeric)
      join items i on i.id = r.item_id
     where i.id = any (v_altered)
     group by i.id
  ), made as (
    select u.item_id, u.base_id,
           least(u.taken, greatest(0, -(
             select sum(t.quantity_signed) from inventory_transactions t where t.item_id = u.item_id
           ))) as quantity
      from used u
  )
  insert into inventory_transactions (item_id, quantity_signed, reason, metadata)
  select c.item_id, c.quantity_signed, 'assemble',
         c.link || jsonb_build_object('order_id', p_order_id, 'made_when_used', true)
    from made m
   cross join lateral (values
      (1, m.item_id, m.quantity, jsonb_build_object('converted_from_item_id', m.base_id)),
      (2, m.base_id, -m.quantity, jsonb_build_object('converted_to_item_id', m.item_id))
    ) as c(n, item_id, quantity_signed, link)
   where m.quantity > 0
   order by m.item_id, c.n;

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
