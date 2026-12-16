-- The public (anon) key is in every visitor's browser. Row level security
-- already refuses it on these tables, so nothing it can read changes here:
-- this removes the table permissions underneath, so one mistaken policy can
-- no longer expose a table (findings SD-001, SD-002, SD-005, SD-008).
-- The site reads and writes these tables on the server with the service role,
-- and signed-in staff and customers use the `authenticated` role; neither is
-- touched.

-- Tables with no policy for anon: no permissions at all.
revoke all on table
  public.admin_audit_log,
  public.admin_users,
  public.api_configs,
  public.appointment_reminders,
  public.bolster_bom_lines,
  public.bolster_length_config,
  public.bom_lines,
  public.bom_template_keys,
  public.bom_template_lines,
  public.bom_templates,
  public.cart_items,
  public.carts,
  public.commission_schemes,
  public.commissions,
  public.config_upload,
  public.customer_addresses,
  public.customers,
  public.customization_configs,
  public.filling_color_overrides,
  public.inventory_transactions,
  public.item_overlay_mappings,
  public.item_prices,
  public.items,
  public.media_assets,
  public.media_folders,
  public.milestone_bonuses,
  public.milestone_rungs,
  public.mp_config_response_photos,
  public.mp_config_responses,
  public.mp_maker_configs,
  public.order_emails,
  public.order_items,
  public.order_payments,
  public.order_timeline,
  public.orders,
  public.partner_emails,
  public.partner_milestones,
  public.partner_payment_details,
  public.partner_payouts,
  public.partner_users,
  public.partner_whatsapp,
  public.pillow_products,
  public.product_prices,
  public.rma_emails,
  public.rma_request_items,
  public.rma_requests,
  public.rma_status_events,
  public.rule_graphs,
  public.service_prices,
  public.sizing_photo_drive_trash,
  public.slide_in_page_publishes,
  public.slide_in_sections,
  public.stripe_webhook_failures,
  public.tax_rates
from anon;

-- Each person's own rows only: the policy is for signed-in users, so anon
-- needs nothing on these two either.
alter policy "Allow users to view their own data" on public.customers_data to authenticated;
alter policy "customer reads own readjustments" on public.readjustment_bookings to authenticated;
revoke all on table public.customers_data, public.readjustment_bookings from anon;

-- Public-read tables: anon is left with SELECT alone (partners is narrowed
-- further below). One transaction, so no reader sees the gap.
revoke all on table
  public.blog_posts,
  public.categories,
  public.faq_categories,
  public.faq_items,
  public.faq_page_items,
  public.faq_page_sets,
  public.partners,
  public.partners_page,
  public.product_images,
  public.product_options,
  public.product_variants,
  public.products,
  public.shipping_methods,
  public.site_settings
from anon;
grant select on table
  public.blog_posts,
  public.categories,
  public.faq_categories,
  public.faq_items,
  public.faq_page_items,
  public.faq_page_sets,
  public.partners_page,
  public.product_images,
  public.product_options,
  public.products,
  public.site_settings
to anon;

-- These two already hid columns from anon (a variant's cost, a method's
-- internal fields). Revoking above also cleared their column grants, so the
-- same columns are granted back, unchanged.
grant select (
  id, product_id, sku, title, option1, option2, option3, price, compare_at_price, currency,
  stock_quantity, track_inventory, weight_grams, image_url, is_active, position, stripe_price_id,
  item_id, pillow_product_id, shopify_variant_id, created_at, updated_at, price_key,
  stripe_price_id_test
) on table public.product_variants to anon;
grant select (
  id, slug, content, base_rate, free_above, currency, countries, is_active, position, created_at,
  updated_at, rate_source, easyship_strategy, easyship_courier_service_id, collect_location_id
) on table public.shipping_methods to anon;

-- Partners: anon reads what the Our Partners page shows and nothing else.
-- A partner's referral code, commission terms, self-purchase allowance,
-- customer-discount setting and WhatsApp preference are for the partner, once
-- joined, and for Staff.
grant select (
  id, name, logo_url, website_url, description, position, visible, media_asset_id,
  type, address, postal_code, branch_name, bookable, parent_id
) on table public.partners to anon;

-- A new table no longer starts with anon permissions. Migrations run as
-- postgres; a public-read table grants SELECT to anon itself.
alter default privileges for role postgres in schema public revoke all on tables from anon;
