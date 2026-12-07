import { describe, expect, it } from "vitest";
import { archiveRefusal, entryArchiveRefusal, isArchived, isArchivedEntry, type ArchiveRow } from "../archive";
import { groupPairs } from "../queue-pairs";
import { resultStage, type StageInput } from "../result-stage";

const NOW = new Date("2026-12-06T08:00:00Z");

type Row = ArchiveRow & StageInput;

const row = (over: Partial<Row> & { id: string }): Row => ({
  status: "held",
  source: "manual",
  payment_intent_id: null,
  created_at: "2026-12-05T08:00:00Z",
  order_id: null,
  topup_paid_at: null,
  authorized_amount: null,
  order: null,
  product_type: "pillow",
  paired_build_id: null,
  archived_at: null,
  ...over,
});

const staged = (r: Row) => ({ row: r, ...resultStage(r, NOW) });

const ARCHIVED = "2026-12-06T07:00:00Z";

describe("archiveRefusal", () => {
  it.each([
    ["an Unfinished draft", row({ id: "d", status: null })],
    ["a declined Result", row({ id: "c", status: "declined" })],
    ["a handed-over Result", row({ id: "h", status: "captured", order_id: "o", order: { status: "delivered", delivered_at: "2026-12-01T00:00:00Z" } })],
    ["a measurement that was never bought", row({ id: "m", status: "held", source: "manual" })],
    ["an abandoned checkout with no hold", row({ id: "a", status: "held", source: "online_purchase", authorized_amount: 320 })],
    ["an assisted build waiting to be assigned, with no hold", row({ id: "s", status: "held", source: "staff_assisted" })],
  ])("lets %s be archived", (_label, r) => {
    expect(archiveRefusal(staged(r))).toBeNull();
  });

  it.each([
    ["a Result with a live card hold", row({ id: "p", status: "held", source: "online_purchase", payment_intent_id: "pi_1" }), /card hold/],
    ["an assigned build the customer can still pay for", row({ id: "w", status: "assigned", source: "staff_assisted" }), /can still pay/],
    ["a paid build still to be made", row({ id: "b", status: "captured", order_id: "o", order: { status: "confirmed", delivered_at: null } }), /isn't delivered yet/],
    ["a shipped build", row({ id: "x", status: "captured", order_id: "o", order: { status: "shipped", delivered_at: null } }), /isn't delivered yet/],
    ["an expiring hold", row({ id: "r", status: "assigned", payment_intent_id: "pi_2", created_at: "2026-11-20T00:00:00Z" }), /Hold expiring/],
    ["an interrupted accept", row({ id: "i", status: "accepted" }), /Accept interrupted/],
    ["a delivered order flagged for attention", row({ id: "n", status: "captured", order_id: "o", order: { status: "delivered", delivered_at: "2026-12-01T00:00:00Z", needs_attention: true } }), /needs attention/],
  ])("refuses %s, saying why", (_label, r, why) => {
    expect(archiveRefusal(staged(r))).toMatch(why);
  });
});

describe("isArchived", () => {
  it("hides an archived Result nobody needs to act on", () => {
    expect(isArchived(staged(row({ id: "d", status: null, archived_at: ARCHIVED })))).toBe(true);
  });

  it("does not hide a Result that was never archived", () => {
    expect(isArchived(staged(row({ id: "d", status: null })))).toBe(false);
  });

  it("puts an archived draft back in the queue once the customer holds it", () => {
    const heldLater = row({ id: "d", status: "held", source: "online_purchase", payment_intent_id: "pi_3", archived_at: ARCHIVED });
    expect(staged(heldLater).stage).toBe("needs_assign");
    expect(isArchived(staged(heldLater))).toBe(false);
  });

  it("puts an archived delivered order back in the queue when it is flagged for attention", () => {
    const flagged = row({
      id: "h",
      status: "captured",
      order_id: "o",
      order: { status: "delivered", delivered_at: "2026-12-01T00:00:00Z", needs_attention: true },
      archived_at: ARCHIVED,
    });
    expect(isArchived(staged(flagged))).toBe(false);
  });
});

describe("a Paired build", () => {
  const anchor = (over: Partial<Row>) => row({ id: "a", paired_build_id: "a", ...over });
  const companion = (over: Partial<Row>) => row({ id: "b", paired_build_id: "a", product_type: "bolster", ...over });

  it("is archived only when both builds are", () => {
    const [half] = groupPairs([staged(anchor({ status: "declined", archived_at: ARCHIVED })), staged(companion({ status: "declined" }))]);
    expect(half!.companion).not.toBeNull();
    expect(isArchivedEntry(half!)).toBe(false);

    const [both] = groupPairs([
      staged(anchor({ status: "declined", archived_at: ARCHIVED })),
      staged(companion({ status: "declined", archived_at: ARCHIVED })),
    ]);
    expect(isArchivedEntry(both!)).toBe(true);
  });

  it("is refused when either build is live, naming which", () => {
    const [entry] = groupPairs([
      staged(anchor({ status: "held", source: "staff_assisted" })),
      staged(companion({ status: "assigned", source: "staff_assisted" })),
    ]);
    expect(entryArchiveRefusal(entry!)).toBe("Mbolster: The customer can still pay. Cancel it first.");
  });
});
