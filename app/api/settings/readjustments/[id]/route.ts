import { NextResponse } from "next/server";
import { z } from "zod/v4";

import { deleteEvent, getEventTiming } from "@/lib/appointments/calendar";
import { cancelAppointment } from "@/lib/appointments/cancel";
import { getReminderByEventId } from "@/lib/appointments/reminders-db";
import {
  APPOINTMENT_SETTING_KEYS,
  parseAppointmentSettings,
} from "@/lib/appointments/settings";
import { getAdminContext, requireAdmin } from "@/lib/auth/admin";
import { recordAdminAction } from "@/lib/auth/audit";
import { addOrderTimelineEvent } from "@/lib/ecommerce/orders";
import { grantVisitAttended } from "@/lib/points/activity";
import { STAFF_ACTIONS, type StaffAction } from "@/lib/readjustment/lifecycle";
import { refundCancelledReadjustment, staffCancelMayRefund } from "@/lib/readjustment/refund";
import { getSiteSettings } from "@/lib/site-settings";
import { supabaseAdmin } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const COLUMNS =
  "id, customer_id, status, purchase_source, order_item_id, order_number, product_label, product_type, tier, purchase_paid_at, unlisted_where, unlisted_reference, complimentary, fee_amount, fee_order_id, location_name, start_at, end_at, guest_name, phone, email, calendar_event_id, created_at";

async function load(id: string) {
  const admin = supabaseAdmin();
  const { data, error } = await admin.from("readjustment_bookings").select(COLUMNS).eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const { data: line } = data.order_item_id
    ? await admin.from("order_items").select("order_id").eq("id", data.order_item_id).maybeSingle()
    : { data: null };
  const { data: feeOrder } = data.fee_order_id
    ? await admin.from("orders").select("order_number, status").eq("id", data.fee_order_id).maybeSingle()
    : { data: null };
  return {
    ...data,
    purchase_order_id: (line?.order_id as string | undefined) ?? null,
    fee_order_number: (feeOrder?.order_number as string | undefined) ?? null,
    fee_order_status: (feeOrder?.status as string | undefined) ?? null,
  };
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin("appointments");
  if (denied) return denied;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  try {
    const booking = await load(id);
    if (!booking) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ ok: true, booking });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Failed to load" }, { status: 500 });
  }
}

const ActionSchema = z.object({ action: z.enum(Object.keys(STAFF_ACTIONS) as [StaffAction, ...StaffAction[]]) });

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin("appointments-edit");
  if (denied) return denied;
  const { id } = await params;
  const parsed = ActionSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  const action = parsed.data.action;
  const rule = STAFF_ACTIONS[action];

  const before = await load(id).catch(() => null);
  if (!before) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!(rule.from as readonly string[]).includes(before.status as string)) {
    return NextResponse.json(
      { error: `A booking that is ${before.status} cannot be marked ${action.replace("_", "-")}` },
      { status: 409 },
    );
  }

  const paidFee = {
    complimentary: before.complimentary as boolean,
    fee_order_id: (before.fee_order_id as string | null) ?? null,
  };
  if (action === "cancel" && staffCancelMayRefund(paidFee, before.status as string)) {
    const refundDenied = await requireAdmin("orders-refund");
    if (refundDenied) return refundDenied;
  }

  const admin = supabaseAdmin();
  const now = new Date().toISOString();

  let liveStart: string | null = null;
  if (action === "cancel" && before.calendar_event_id) {
    const eventId = before.calendar_event_id as string;
    liveStart = (await getEventTiming(eventId).catch(() => null))?.startsAt ?? null;
    try {
      await deleteEvent(eventId);
    } catch (e) {
      return NextResponse.json(
        { error: `Could not remove the calendar event: ${e instanceof Error ? e.message : e}` },
        { status: 502 },
      );
    }
    try {
      const row = await getReminderByEventId(eventId);
      if (row) {
        const settings = parseAppointmentSettings(
          await getSiteSettings([...APPOINTMENT_SETTING_KEYS]),
        );
        await cancelAppointment(row, settings, { cause: "removed", startsAt: liveStart });
      }
    } catch (e) {
      console.error("[readjustments] cancel notice", e instanceof Error ? e.message : e);
    }
  }

  const { data: moved, error } = await admin
    .from("readjustment_bookings")
    .update({ status: rule.to, updated_at: now })
    .eq("id", id)
    .eq("status", before.status as string)
    .select("id");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!moved?.length) {
    const { data: current } = await admin
      .from("readjustment_bookings")
      .select("status")
      .eq("id", id)
      .maybeSingle();
    if (current?.status !== rule.to) {
      return NextResponse.json({ error: "This booking just changed — refresh" }, { status: 409 });
    }
  }

  if (action === "cancel" && moved?.length) {
    await refundCancelledReadjustment(
      admin,
      {
        id,
        complimentary: before.complimentary as boolean,
        fee_order_id: (before.fee_order_id as string | null) ?? null,
        start_at: liveStart ?? (before.start_at as string),
        guest_name: before.guest_name as string,
        product_label: before.product_label as string,
        email: (before.email as string | null) ?? null,
        location_name: (before.location_name as string | null) ?? null,
      },
      before.status as string,
      "staff",
    );
  }

  if (action === "attended" && before.fee_order_id && before.fee_order_status === "confirmed") {
    await admin
      .from("orders")
      .update({ status: "delivered", delivered_at: now })
      .eq("id", before.fee_order_id as string)
      .eq("status", "confirmed");
    await addOrderTimelineEvent(
      before.fee_order_id as string,
      "service_rendered",
      "Re-adjustment visit attended",
      { readjustment_booking_id: id },
    ).catch(() => {});
  }

  if (action === "attended") await grantVisitAttended(admin, id);

  await recordAdminAction({
    actor: await getAdminContext(),
    action: `readjustment.${action}`,
    entityType: "readjustment_booking",
    entityId: id,
    before: { status: before.status },
    after: { status: rule.to },
  });

  return NextResponse.json({ ok: true, booking: await load(id) });
}
