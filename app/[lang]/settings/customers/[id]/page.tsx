import { DEFAULT_LOCALE, isSupportedLocale, type Locale } from "@/lib/i18n/locales";
import { requireAdminPage, type AdminContext } from "@/lib/auth/admin";
import { hasPermission } from "@/lib/auth/permissions";
import { readCustomerUnsubscribeReason } from "@/lib/marketing-consent/unsubscribe-reasons-server";
import { nextStep } from "@/lib/crm/next-step";
import { readNextStepFacts } from "@/lib/crm/next-step-server";
import { getAdminCustomer, getAdminCustomerLifecycle } from "@/lib/ecommerce/admin/customers";
import { listCustomerNotes } from "@/lib/crm/notes";
import { getMigratedCustomer } from "@/lib/customer-migration/overview";
import { listCustomerFittings } from "@/lib/fitting-import/records";
import { listResultFittings } from "@/lib/fitting-import/result-fittings";
import type { StaffPeopleResult } from "@/lib/customer-pillow/staff";
import { loadStaffPeople } from "@/lib/customer-pillow/staff-server";
import { loadCustomerBolster, type CustomerBolsterResult } from "@/lib/customer-pillow/bolster";
import { readContactFacts } from "@/lib/crm/contact-facts";
import type { ContactFactsResult } from "@/lib/crm/contact-status";
import { readCustomerEntry } from "@/lib/crm/customer-entry";
import { readCustomerReviews } from "@/lib/crm/google-review-match-server";
import { loadAccountOrders, type AccountOrders } from "@/lib/ecommerce/admin/order-people";
import type { AccountQueue } from "@/lib/results/account-queue";
import { loadAccountQueue } from "@/lib/results/admin/account-queue";
import { supabaseAdmin } from "@/lib/supabase/server";
import type { Customer, CustomerAddress } from "@/lib/types/ecommerce";
import { parseCustomerTab } from "@/lib/crm/customer-tabs";
import {
    CustomerDetailClient,
    type CustomerDetailInitialData,
} from "./customer-detail-client";

export const runtime = "nodejs";

export default async function CustomerDetailPage({
    params,
    searchParams,
}: {
    params: Promise<{ lang: string; id: string }>;
    searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
    const [{ lang, id }, query] = await Promise.all([params, searchParams]);
    const tabParam = Array.isArray(query.tab) ? query.tab[0] : query.tab;
    const locale: Locale = isSupportedLocale(lang) ? lang : DEFAULT_LOCALE;

    const ctx = await requireAdminPage("customers", locale);
    const canSeeResults = hasPermission(ctx, "results");

    const [customer, notes, migration, lifecycle, fittings, resultFittings, unsubscribeReason, next, reviews] = await Promise.all([
        getAdminCustomer(id),
        listCustomerNotes(id).catch(() => null),
        getMigratedCustomer(id),
        getAdminCustomerLifecycle(id).catch(() => null),
        listCustomerFittings(id).catch(() => null),
        canSeeResults ? listResultFittings(supabaseAdmin(), id).catch(() => null) : Promise.resolve([]),
        readCustomerUnsubscribeReason(supabaseAdmin(), id).catch(() => null),
        readNextStepFacts(supabaseAdmin(), id)
            .then((facts) => (facts ? nextStep(facts, new Date()) : null))
            .catch(() => null),
        readCustomerReviews(supabaseAdmin(), id).catch(() => null),
    ]);

    const [pillow, bolster, contact, entry, results, orders] = customer.ok
        ? await Promise.all([
              readPillow(id, fittings),
              readBolster(id),
              readContact(customer.row as Customer, ctx),
              readCustomerEntry(supabaseAdmin(), customer.row as Customer, { results: canSeeResults }),
              canSeeResults ? readResults(customer.row as Customer) : undefined,
              readOrders(customer.row as Customer),
          ])
        : [undefined, undefined, undefined, undefined, undefined, undefined];

    const initialData: CustomerDetailInitialData = {
        customer: customer.ok
            ? { ok: true, row: customer.row as Customer }
            : { error: customer.error },
        notes,
        migration,
        lifecycle,
        unsubscribeReason,
        nextStep: next,
        fittings,
        resultFittings,
        pillow,
        bolster,
        contact,
        entry,
        addresses: customer.ok ? ((customer.row as { customer_addresses?: CustomerAddress[] }).customer_addresses ?? []) : [],
        reviews,
        results,
        orders,
    };

    return (
        <CustomerDetailClient
            initialData={initialData}
            canEdit={hasPermission(ctx, "customers-edit")}
            canFit={hasPermission(ctx, "customer-fittings")}
            canImport={hasPermission(ctx, "customer-import")}
            canCreateOrder={hasPermission(ctx, "orders-edit")}
            canOpenOrders={hasPermission(ctx, "orders")}
            canRecordPayments={hasPermission(ctx, "orders-edit") && hasPermission(ctx, "results-edit")}
            canLinkResults={hasPermission(ctx, "results-edit") && hasPermission(ctx, "customers-edit")}
            canEditResults={hasPermission(ctx, "results-edit")}
            viewer={{ userId: ctx.userId, grantsAll: ctx.grantsAll }}
            initialTab={parseCustomerTab(tabParam)}
        />
    );
}

async function readPillow(
    customerId: string,
    fittings: Awaited<ReturnType<typeof listCustomerFittings>> | null,
): Promise<StaffPeopleResult> {
    try {
        const loaded = await loadStaffPeople(customerId, fittings ?? []);
        return loaded.ok ? loaded.people : null;
    } catch {
        return null;
    }
}

async function readResults(row: Customer): Promise<AccountQueue | null> {
    try {
        return await loadAccountQueue(supabaseAdmin(), row);
    } catch (e) {
        console.error(`[customer] ${row.id} Results not loaded:`, e instanceof Error ? e.message : e);
        return null;
    }
}

async function readOrders(row: Customer): Promise<AccountOrders | null> {
    try {
        return await loadAccountOrders(supabaseAdmin(), row);
    } catch (e) {
        console.error(`[customer] ${row.id} orders not loaded:`, e instanceof Error ? e.message : e);
        return null;
    }
}

async function readBolster(customerId: string): Promise<CustomerBolsterResult> {
    try {
        const loaded = await loadCustomerBolster(supabaseAdmin(), customerId);
        return loaded.ok ? loaded.bolster : null;
    } catch {
        return null;
    }
}

async function readContact(row: Customer, ctx: AdminContext): Promise<ContactFactsResult> {
    try {
        const facts = await readContactFacts(supabaseAdmin(), row, {
            bookings: hasPermission(ctx, "appointments"),
            results: hasPermission(ctx, "results"),
        });
        return { ok: true, facts };
    } catch {
        return { ok: false };
    }
}
