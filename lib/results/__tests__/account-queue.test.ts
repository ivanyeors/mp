import { describe, expect, it } from "vitest";
import type { Sleeper } from "@/lib/customer-pillow/people";
import type { StaffUnit } from "@/lib/customer-pillow/staff";
import {
  accountEntries,
  entryPerson,
  isPersons,
  resultActions,
  type AccountEntry,
  type AccountQueueRow,
  type ResultRights,
} from "../account-queue";

const NOW = new Date("2026-12-18T06:00:00.000Z");
const ago = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();
const ETHAN = "s-ethan";
const SLEEPERS: Sleeper[] = [{ id: ETHAN, name: "Ethan" }];
const EVERYTHING: ResultRights = { customersEdit: true, customerFittings: true };

const row = (id: string, over: Partial<AccountQueueRow> = {}): AccountQueueRow => ({
  id,
  data: {},
  source: "online_purchase",
  status: null,
  product_type: "pillow",
  paired_build_id: null,
  customer_id: "c-grace",
  customer_email: "grace@example.test",
  created_at: ago(2),
  ...over,
});

const waiting = (id: string, over: Partial<AccountQueueRow> = {}) =>
  row(id, { status: "assigned", source: "manual", assigned_at: ago(2), ...over });
const dropped = (id: string, over: Partial<AccountQueueRow> = {}) => row(id, { status: null, source: "manual", ...over });
const paid = (id: string) =>
  row(id, {
    status: "captured",
    order_id: `o-${id}`,
    payment_intent_id: `pi_${id}`,
    order: { status: "delivered", paid_at: ago(9), delivered_at: ago(5) },
  });

const unitFor = (resultId: string, sleeperId: string | null = ETHAN): StaffUnit => ({
  orderItemId: `line-${resultId}`,
  unit: 1,
  orderId: `o-${resultId}`,
  orderNumber: "MP-1",
  resultId,
  paidAt: ago(9),
  productType: "pillow",
  name: "Custom Mpillow",
  size: "M",
  answered: true,
  forSomeoneUnnamed: false,
  sleeperId,
  removedByCustomer: false,
});

function entryOf(rows: AccountQueueRow[], id: string): AccountEntry {
  const found = accountEntries(rows, NOW).find((e) => e.entry.lead.row.id === id);
  if (!found) throw new Error(`no entry led by ${id}`);
  return found;
}

const changeWho = (actions: ReturnType<typeof resultActions>) => actions.whoseUnit !== null || actions.relink;

describe("the actions a Result offers on the Customer page", () => {
  it("offers Unlink customer… on a Result Staff linked, only with customers-edit", () => {
    const entry = entryOf([dropped("linked", { staff_linked: true })], "linked");
    expect(resultActions(entry, [], EVERYTHING).unlink).toBe(true);
    expect(resultActions(entry, [], { customersEdit: false, customerFittings: true }).unlink).toBe(false);
    expect(resultActions(entryOf([dropped("own")], "own"), [], EVERYTHING).unlink).toBe(false);
  });

  it("offers Change who it's for… on a Dropped Result through the link, and never without customer-fittings", () => {
    const entry = entryOf([dropped("draft")], "draft");
    expect(entry.tabs).toEqual(["dropped"]);
    expect(resultActions(entry, [], EVERYTHING)).toMatchObject({ relink: true, whoseUnit: null });
    expect(changeWho(resultActions(entry, [], { customersEdit: true, customerFittings: false }))).toBe(false);
    expect(changeWho(resultActions(entry, [], { customersEdit: false, customerFittings: true }))).toBe(false);
  });

  it("offers no Change who it's for… on a Result that is not Dropped and has no paid unit", () => {
    const toDo = entryOf([row("held", { status: "held", payment_intent_id: "pi_held", source: "online_purchase" })], "held");
    const wait = entryOf([waiting("waiting")], "waiting");
    expect(toDo.tabs).toEqual(["to_do"]);
    expect(wait.tabs).toEqual(["waiting"]);
    expect(changeWho(resultActions(toDo, [], EVERYTHING))).toBe(false);
    expect(changeWho(resultActions(wait, [], EVERYTHING))).toBe(false);
  });

  it("changes who a paid Result is for through its order unit, only with customer-fittings", () => {
    const entry = entryOf([paid("bought")], "bought");
    const unit = unitFor("bought");
    expect(entry.tabs).toEqual(["done"]);
    expect(resultActions(entry, [unit], EVERYTHING)).toMatchObject({ whoseUnit: unit, relink: false });
    expect(changeWho(resultActions(entry, [unit], { customersEdit: true, customerFittings: false }))).toBe(false);
  });

  it("offers Change who it's for… on a Dropped Result for someone not yet named, on an account with no Sleepers", () => {
    const grandma = dropped("grandma", { data: { pillowFor: "other", name: "Grandma" } });
    const entry = entryOf([grandma], "grandma");
    expect(entryPerson(entry, [], [])).toEqual({ newName: "Grandma" });
    expect(resultActions(entry, [], EVERYTHING).relink).toBe(true);
  });

  it("enables Request payment only on an assigned build with an email", () => {
    expect(resultActions(entryOf([waiting("w")], "w"), [], EVERYTHING).payable).toBe(true);
    expect(resultActions(entryOf([waiting("w", { customer_email: null })], "w"), [], EVERYTHING).payable).toBe(false);
    expect(resultActions(entryOf([waiting("w", { customer_email: "" })], "w"), [], EVERYTHING).payable).toBe(false);
    expect(resultActions(entryOf([row("h", { status: "held", payment_intent_id: "pi_h" })], "h"), [], EVERYTHING).payable).toBe(false);
    expect(resultActions(entryOf([dropped("d")], "d"), [], EVERYTHING).payable).toBe(false);
  });
});

describe("Record in-store payment… on the Customer page", () => {
  const ORDERS: ResultRights = { ...EVERYTHING, orders: true };
  const BUILT = { suggested_size: "M", suggested_tier: "premium", suggested_length: "medium" };
  const built = (id: string, over: Partial<AccountQueueRow> = {}) => row(id, { ...BUILT, ...over });
  const didNotPay = (id: string, over: Partial<AccountQueueRow> = {}) =>
    built(id, { status: "held", source: "manual", assigned_at: ago(2), ...over });
  const savedNotBought = (id: string, over: Partial<AccountQueueRow> = {}) =>
    built(id, { status: "held", source: "online_customization", ...over });

  it("is offered on Did not pay and Saved, not bought, to Staff with Orders", () => {
    expect(resultActions(entryOf([didNotPay("d")], "d"), [], ORDERS, NOW).recordPayment).toBe(true);
    expect(resultActions(entryOf([savedNotBought("s")], "s"), [], ORDERS, NOW).recordPayment).toBe(true);
  });

  it("is offered on Left at the card step: Staff judge whether its customer paid at the counter", () => {
    const cardStep = built("c", { status: "held", source: "online_purchase", authorized_amount: 510 });
    expect(resultActions(entryOf([cardStep], "c"), [], ORDERS, NOW).recordPayment).toBe(true);
    const carded = built("k", { status: "held", source: "online_purchase", authorized_amount: 510, payment_intent_id: "pi_k" });
    expect(resultActions(entryOf([carded], "k"), [], ORDERS, NOW).recordPayment).toBe(false);
  });

  it("is offered on Hold expired, Cancelled and Declined, with or without a card hold Stripe is asked about, but not once its balance was paid online", () => {
    for (const status of ["expired", "cancelled", "declined"]) {
      const ended = built("x", { status, source: "online_purchase", authorized_amount: 510 });
      expect(resultActions(entryOf([ended], "x"), [], ORDERS, NOW).recordPayment, status).toBe(true);
      const carded = built("y", { status, source: "online_purchase", authorized_amount: 510, payment_intent_id: "pi_y" });
      expect(resultActions(entryOf([carded], "y"), [], ORDERS, NOW).recordPayment, status).toBe(true);
    }
    const toppedUp = built("z", { status: "expired", source: "online_purchase", authorized_amount: 510, topup_paid_at: ago(1) });
    expect(resultActions(entryOf([toppedUp], "z"), [], ORDERS, NOW).recordPayment).toBe(false);
  });

  it("is not offered on a Partner-assisted one, at the card step or ended, which keeps its card hold", () => {
    const partner = built("p", { status: "held", source: "online_purchase", authorized_amount: 510, attribution_source: "assist" });
    expect(resultActions(entryOf([partner], "p"), [], ORDERS, NOW).recordPayment).toBe(false);
    const cancelled = built("q", { status: "cancelled", source: "online_purchase", attribution_source: "assist" });
    expect(resultActions(entryOf([cancelled], "q"), [], ORDERS, NOW).recordPayment).toBe(false);
  });

  it("is not offered on an Assisted one, which its customer pays from the finish page", () => {
    expect(resultActions(entryOf([didNotPay("a", { source: "staff_assisted" })], "a"), [], ORDERS, NOW).recordPayment).toBe(false);
    expect(resultActions(entryOf([didNotPay("b", { source: "staff_assisted", status: "cancelled" })], "b"), [], ORDERS, NOW).recordPayment).toBe(false);
  });

  it("is not offered without Orders", () => {
    expect(resultActions(entryOf([didNotPay("d")], "d"), [], EVERYTHING, NOW).recordPayment).toBe(false);
  });

  it("needs an email or a customer on the Result", () => {
    const none = didNotPay("d", { customer_email: null, customer_id: null });
    expect(resultActions(entryOf([none], "d"), [], ORDERS, NOW).recordPayment).toBe(false);
    const idOnly = didNotPay("d", { customer_email: null });
    expect(resultActions(entryOf([idOnly], "d"), [], ORDERS, NOW).recordPayment).toBe(true);
  });

  it("is not offered on a Draft, one with no build to price, one waiting on its Order, or a paid one", () => {
    expect(resultActions(entryOf([dropped("x")], "x"), [], ORDERS, NOW).recordPayment).toBe(false);
    const unbuilt = row("u", { status: "cancelled" });
    expect(resultActions(entryOf([unbuilt], "u"), [], ORDERS, NOW).recordPayment).toBe(false);
    const ordered = didNotPay("o", { status: "awaiting_payment", order_id: "o-o" });
    expect(resultActions(entryOf([ordered], "o"), [], ORDERS, NOW).recordPayment).toBe(false);
    expect(resultActions(entryOf([paid("p")], "p"), [], ORDERS, NOW).recordPayment).toBe(false);
  });

  it("on a pair, only when both builds qualify", () => {
    const both = [
      didNotPay("pillow", { paired_build_id: "pillow" }),
      didNotPay("bolster", { paired_build_id: "pillow", product_type: "bolster" }),
    ];
    expect(resultActions(entryOf(both, "pillow"), [], ORDERS, NOW).recordPayment).toBe(true);
    const mixed = [
      didNotPay("pillow", { paired_build_id: "pillow" }),
      built("bolster", { paired_build_id: "pillow", product_type: "bolster", status: "assigned", assigned_at: ago(1) }),
    ];
    const entry = entryOf(mixed, "pillow");
    expect(entry.entry.companion?.row.id).toBe("bolster");
    expect(resultActions(entry, [], ORDERS, NOW).recordPayment).toBe(false);
  });
});

describe("a Paired build on the Customer page", () => {
  const anchor = row("pillow", {
    paired_build_id: "pillow",
    status: "held",
    payment_intent_id: "pi_pair",
    data: { pillowFor: "other", sleeperId: ETHAN, pillowForBy: "staff" },
  });
  const companion = row("bolster", {
    paired_build_id: "pillow",
    product_type: "bolster",
    status: "held",
    data: { pillowFor: "self" },
  });

  function listed(rows: AccountQueueRow[], units: StaffUnit[] = []) {
    const entries = accountEntries(rows, NOW);
    const personOf = (e: AccountEntry) => entryPerson(e, units, SLEEPERS);
    const ids = (shown: AccountEntry[]) =>
      shown.flatMap((e) => [e.entry.lead.row.id, ...(e.entry.companion ? [e.entry.companion.row.id] : [])]);
    return {
      holder: ids(entries.filter((e) => isPersons(personOf(e), null))),
      ethan: ids(entries.filter((e) => isPersons(personOf(e), ETHAN))),
      someoneElse: ids(entries.filter((e) => !("sleeperId" in personOf(e)))),
    };
  }

  it("shows once, under the Mpillow's person, with its Mbolster, whichever order the rows come in", () => {
    const expected = { holder: [], ethan: ["pillow", "bolster"], someoneElse: [] };
    expect(listed([anchor, companion])).toEqual(expected);
    expect(listed([companion, anchor])).toEqual(expected);
  });

  it("follows the Mpillow's paid unit, not the Mbolster's own answer", () => {
    const units = [unitFor("pillow", null)];
    expect(listed([anchor, companion], units)).toEqual({ holder: ["pillow", "bolster"], ethan: [], someoneElse: [] });
  });
});
