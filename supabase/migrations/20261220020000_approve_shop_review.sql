-- Approve a Shop review and pay its review_checked points in one transaction
-- (ADR 0070 f). Before this, the app moved the review to approved and then
-- called grant_review_checked() on its own: a grant that failed left the
-- review approved and unpaid, and approving it again could never pay, since
-- only the move into approved pays (an edit of a review approved before
-- review points existed, or while they paid 0, must never pay). Here the
-- grant runs inside the move: if it fails, the move rolls back, the review is
-- as it was, and Staff approve it again.
--
-- approve_shop_review(review, from) moves the review to approved only from
-- one of `from`, never from approved, then pays through
-- grant_review_checked(). Returns the points paid (0 when the review earns
-- none), or null when the review was not in `from` and nothing changed.
-- Called by Staff's Approve (lib/reviews/shop-reviews.ts). Server-only.
-- Idempotent.

create or replace function public.approve_shop_review(p_review_id uuid, p_from text[])
returns integer
language plpgsql
volatile
security definer
set search_path = public
as $$
begin
  update product_reviews
     set status = 'approved'
   where id = p_review_id
     and status::text = any (p_from)
     and status <> 'approved';
  if not found then
    return null;
  end if;
  return grant_review_checked(p_review_id);
end;
$$;

revoke execute on function public.approve_shop_review(uuid, text[]) from public, anon, authenticated;
grant execute on function public.approve_shop_review(uuid, text[]) to service_role;
