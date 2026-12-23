-- adds rows to live stock history: one adjustment per Cervical Neck Support size, bringing its on hand to zero, decided by the owner 2026-12-22 (ADR 0075, PRD decision 7)
--
-- A Neck support is made from a filling when a pillow is built, so it is not
-- separate stock. On hand is stored nowhere: it is the sum of
-- inventory_transactions (inventory_balances, and variant_stock over that), so
-- one row per Item zeroes it everywhere and the history stays. No existing row
-- is changed.
--
-- Which Items: isNeckSupportItem in lib/spatial-fillings/filling-groups.ts,
-- retired ones included, since inventory_balances counts those too. The amount
-- is whatever on hand is when this runs. An Item already at zero gets no row,
-- so running it again, or on a database with no neck supports, adds nothing.
--
-- Apply only after slices 05 and 08 are promoted (before that a sale still
-- moves these counts) and the owner has seen this list, read just before.
-- Read only; `on_hand` goes to 0 and `value_at_cost` leaves stock value:
--
-- BEFORE QUERY
--   select i.id, i.name, i.size, i.is_active, b.on_hand, p.cost_price,
--          b.on_hand * p.cost_price as value_at_cost,
--          sum(b.on_hand * p.cost_price) over () as total_value_at_cost
--     from public.items i
--     join public.inventory_balances b on b.item_id = i.id
--     left join public.item_prices p on p.item_id = i.id
--    where i.category = 'accessories' and i.name ~* 'cervical|neck support'
--      and b.on_hand <> 0
--    order by i.is_active desc, array_position(array['XS', 'S', 'M', 'L', 'XL'], i.size), i.id;
-- END BEFORE QUERY

insert into public.inventory_transactions (item_id, quantity_signed, reason, metadata)
select i.id, -sum(t.quantity_signed), 'adjustment', jsonb_build_object('reason', 'neck_supports_not_counted')
  from public.items i
  join public.inventory_transactions t on t.item_id = i.id
 where i.category = 'accessories' and i.name ~* 'cervical|neck support'
 group by i.id
having sum(t.quantity_signed) <> 0;
