import { describe, expect, it } from "vitest";

import { buildPillowSheet } from "../sheet";
import {
  guideFor,
  holderName,
  linkDialogView,
  personOptions,
  PersonPick,
  readjustDraftKey,
  reopensDraft,
  sleeperRemovalRefusal,
  unitsFor,
  unnamedUnits,
  type StaffUnit,
} from "../staff";
import type { CustomerPillowView, OwnPillowView } from "../view";

const ana = { id: "a", name: "Ana" };
const ben = { id: "b", name: "Ben" };

describe("readjustDraftKey", () => {
  it("keeps the buyer's key as before, and gives each Sleeper their own", () => {
    expect(readjustDraftKey("c1", null)).toBe("readjust:c1");
    expect(readjustDraftKey("c1", "a")).toBe("readjust:c1:a");
    expect(readjustDraftKey("c1", "a")).not.toBe(readjustDraftKey("c1", "b"));
  });
});

describe("personOptions", () => {
  it("lists the account holder, then the names", () => {
    expect(personOptions("Jamie Lim", [ana, ben]).map((o) => o.name)).toEqual(["Jamie Lim", "Ana", "Ben"]);
  });
  it("offers the form's name first when it matches one, ignoring case and spaces", () => {
    expect(personOptions("Jamie Lim", [ana, ben], "  ben ").map((o) => o.sleeperId)).toEqual(["b", null, "a"]);
    expect(personOptions("Jamie Lim", [ana, ben], "Mei").map((o) => o.sleeperId)).toEqual([null, "a", "b"]);
  });
});

describe("holderName", () => {
  it("is the full name, else the email", () => {
    expect(holderName({ first_name: "Jamie", last_name: " Lim " })).toBe("Jamie Lim");
    expect(holderName({ first_name: null, last_name: null, email: "j@x.test" })).toBe("j@x.test");
  });
});

const unit = (over: Partial<StaffUnit>): StaffUnit => ({
  orderItemId: "l1",
  unit: 1,
  orderId: "o1",
  orderNumber: "MP-1",
  resultId: null,
  paidAt: "2026-11-01T00:00:00Z",
  productType: "pillow",
  name: "Custom Mpillow",
  size: "M",
  answered: false,
  forSomeoneUnnamed: false,
  sleeperId: null,
  removedByCustomer: false,
  ...over,
});

describe("unitsFor", () => {
  it("puts a removed answer under that person still, and an unnamed one under nobody", () => {
    const units = [
      unit({ unit: 1 }),
      unit({ unit: 2, answered: true, sleeperId: "a", removedByCustomer: true }),
      unit({ unit: 3, forSomeoneUnnamed: true }),
    ];
    expect(unitsFor(units, null).map((u) => u.unit)).toEqual([1]);
    expect(unitsFor(units, "a").map((u) => u.unit)).toEqual([2]);
    expect(unnamedUnits(units).map((u) => u.unit)).toEqual([3]);
  });
});

describe("PersonPick", () => {
  it("takes the buyer, a Sleeper id or a new name of 1 to 80 characters", () => {
    expect(PersonPick.safeParse({ sleeperId: null }).success).toBe(true);
    expect(PersonPick.safeParse({ sleeperId: "11111111-1111-4111-8111-111111111111" }).success).toBe(true);
    expect(PersonPick.parse({ newName: "  Mei " })).toEqual({ newName: "Mei" });
    expect(PersonPick.safeParse({ newName: "   " }).success).toBe(false);
    expect(PersonPick.safeParse({ newName: "x".repeat(81) }).success).toBe(false);
    expect(PersonPick.safeParse({ sleeperId: "not-an-id" }).success).toBe(false);
  });
});

describe("sleeperRemovalRefusal", () => {
  it("is null with nothing tied, and names what is tied otherwise", () => {
    expect(sleeperRemovalRefusal("Ana", { units: 0, link: false, fittings: 0 })).toBeNull();
    expect(sleeperRemovalRefusal("Ana", { units: 2, link: true, fittings: 1 })).toBe(
      "Ana has 2 pillows or bolsters bought, a linked pillow and 1 fitting on record, so the name cannot be removed. Rename it, or move those to someone else first.",
    );
  });
});

describe("The Pillow guide of a person", () => {
  const pillow: OwnPillowView = {
    source: "linked",
    size: "M",
    name: "Type-8a",
    orderNumber: null,
    date: null,
    readjusted: false,
    placements: [],
    items: [],
    colorOverrides: [],
    dimensionOverrides: undefined,
  };
  const fitting = (id: string, recommendedSize: string, fittedAt: string) => ({
    id,
    fittedAt,
    shoulderLengthIn: 18,
    neckToBackIn: 2,
    headToBackIn: 0,
    neckLengthIn: 3,
    recommendedSize,
    configurationType: null,
    profileSide: null,
    sleeperType: null,
    sleepSymptoms: [],
    bloodPressure: null,
    acidReflux: null,
    earDiscomfortSideSleep: null,
    bedFirmness: null,
    usesBolster: null,
    ageGroup: null,
    gender: null,
    discoverySource: null,
    referredBy: null,
    servicedBy: null,
    notes: null,
    otherAnswers: [],
  });
  const fittings = [fitting("f-ana", "S", "2026-12-01T00:00:00Z"), fitting("f-jamie", "L", "2026-11-01T00:00:00Z")];
  const assigned = { "f-ana": "a", "f-jamie": null };
  const sheet = (sleeper: typeof ana | null) => {
    const g = guideFor(sleeper, { first_name: "Jamie", last_name: "Lim" }, fittings, assigned);
    return buildPillowSheet({ pillow, customer: g.customer, fittings: g.fittings, origin: "https://mpillow.com", now: new Date() });
  };

  it("names the Sleeper and prints only their fitting", () => {
    const s = sheet(ana);
    expect(s.customerName).toBe("Ana");
    expect(s.fileName).toBe("mpillow-guide-ana.pdf");
    expect(s.fitting?.facts).toContainEqual(["Recommended size", "S"]);
  });

  it("names the account holder and prints none of a Sleeper's fittings", () => {
    const s = sheet(null);
    expect(s.customerName).toBe("Jamie Lim");
    expect(s.fitting?.facts).toContainEqual(["Recommended size", "L"]);
  });
});

describe("The Link dialog follows the person chosen in Name", () => {
  const view = (over: Partial<CustomerPillowView>): CustomerPillowView =>
    ({
      sleeper: null,
      source: "none",
      size: null,
      template: null,
      link: null,
      order: null,
      fitting: null,
      match: null,
      placements: [],
      items: [],
      colorOverrides: [],
      dimensionOverrides: undefined,
      templates: [],
      ownership: null,
      onProfile: false,
      ...over,
    }) as CustomerPillowView;
  const buyer = view({ source: "order", size: "L", order: { orderId: "o", orderNumber: "MP-1", paidAt: "2026-11-01", size: "L", templateName: null } });
  const mum = view({
    sleeper: { id: "m", name: "Mum" },
    source: "linked",
    size: "S",
    template: { id: 514, name: "Type-8a", keys: ["S"] },
    link: { linkedAt: "2026-12-01", linkedBy: "Sophie", readjusted: true },
  });
  const ethan = view({ sleeper: { id: "e", name: "Ethan" } });
  const pillows = [buyer, mum, ethan];

  it("opened on the buyer's card, choosing Mum warns about her re-adjustment and offers her Remove link", () => {
    expect(linkDialogView(pillows, null)).toMatchObject({ title: "Change the pillow", readjusted: false, unlinkLabel: null, size: "L" });
    expect(linkDialogView(pillows, "m")).toMatchObject({
      title: "Change the pillow",
      readjusted: true,
      unlinkLabel: "Remove link",
      size: "S",
      templateId: 514,
    });
  });

  it("choosing someone with nothing, or someone new, is a fresh link", () => {
    expect(linkDialogView(pillows, "e")).toMatchObject({ title: "Link a pillow", readjusted: false, unlinkLabel: null, size: "M", templateId: null });
    expect(linkDialogView(pillows, undefined)).toMatchObject({ pillow: null, title: "Link a pillow", readjusted: false, unlinkLabel: null });
  });
});

describe("reopensDraft", () => {
  it("reopens only the first person with a waiting re-adjustment", () => {
    const drafts = new Set(["readjust:c", "readjust:c:m"]);
    const has = (k: string) => drafts.has(k);
    expect(reopensDraft("readjust:c", [], has)).toBe(true);
    expect(reopensDraft("readjust:c:m", ["readjust:c"], has)).toBe(false);
    expect(reopensDraft("readjust:c:e", ["readjust:c", "readjust:c:m"], has)).toBe(false);
    drafts.delete("readjust:c");
    expect(reopensDraft("readjust:c:m", ["readjust:c"], has)).toBe(true);
  });
});

describe("A guide for a name the PDF cannot print", () => {
  it("prints no name, and the file names still tell two people's guides apart", () => {
    const own: OwnPillowView = {
      source: "linked",
      size: "S",
      name: "Type-8a",
      orderNumber: null,
      date: null,
      readjusted: false,
      placements: [],
      items: [],
      colorOverrides: [],
      dimensionOverrides: undefined,
    };
    const people = [{ id: "m", name: "妈妈" }, { id: "g", name: "婆婆" }];
    const sheets = people.map((p, i) => {
      const g = guideFor(p, { first_name: "Jamie", last_name: "Lim" }, [], {}, i + 1);
      return buildPillowSheet({ pillow: own, customer: g.customer, fittings: g.fittings, fileTag: g.fileTag, origin: "https://mpillow.com", now: new Date() });
    });
    expect(sheets.map((s) => s.customerName)).toEqual([null, null]);
    expect(sheets.map((s) => s.fileName)).toEqual(["mpillow-guide-person-2.pdf", "mpillow-guide-person-3.pdf"]);
    const latin = guideFor({ id: "a", name: "Ana" }, { first_name: "Jamie", last_name: "Lim" }, [], {}, 1);
    expect(buildPillowSheet({ pillow: own, ...latin, origin: "https://mpillow.com", now: new Date() }).fileName).toBe("mpillow-guide-ana.pdf");
  });
});
