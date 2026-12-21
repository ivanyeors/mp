import { describe, expect, it, vi } from "vitest";
import {
  finishedMeasuredByRefusal,
  measuredByAnswer,
  measuredByAsk,
  measuredByChange,
  measuredByLock,
  resultFinished,
  type MeasuredBy,
} from "@/lib/results/measured-by";
import { answersLabel } from "@/lib/results/draft-progress";
import { measurementServiceKey } from "@/lib/pricing/service-lines";

const WEI = "00000000-0000-4000-8000-00000000a001";
const JESS = "00000000-0000-4000-8000-00000000a002";
const byWei = { measured_by_type: "staff", measured_by_staff_id: WEI };
const byCustomer = { measured_by_type: "by_user", measured_by_staff_id: null };
const toJess: MeasuredBy = { type: "staff", staffId: JESS };
const toCustomer: MeasuredBy = { type: "by_user" };

describe("measuredByChange", () => {
  it("tells a move between Staff profiles from a switch between Staff and the customer", () => {
    expect(measuredByChange(byWei, toJess)).toBe("profile");
    expect(measuredByChange(byWei, { type: "staff", staffId: WEI })).toBe("none");
    expect(measuredByChange(byWei, toCustomer)).toBe("type");
    expect(measuredByChange(byCustomer, toJess)).toBe("type");
    expect(measuredByChange(byCustomer, toCustomer)).toBe("none");
    expect(measuredByChange({ measured_by_type: null, measured_by_staff_id: null }, toJess)).toBe("type");
  });

  it("only a type change moves the measurement fee", () => {
    const fee = (type: string | null) => measurementServiceKey({ measured_by_type: type, suggested_tier: "premium" });
    expect(fee("staff")).toBe("measurement_premium");
    expect(fee("by_user")).toBeNull();
    expect(fee(null)).toBeNull();
  });
});

describe("finishedMeasuredByRefusal", () => {
  it("asks who the caller is only for a move between Staff profiles on a submitted Result", async () => {
    const ownerOrAdmin = vi.fn(async () => false);
    expect(await finishedMeasuredByRefusal({ ...byWei, is_final: false }, toCustomer, ownerOrAdmin)).toBeNull();
    expect(await finishedMeasuredByRefusal({ ...byWei, is_final: true }, { type: "staff", staffId: WEI }, ownerOrAdmin)).toBeNull();
    expect(await finishedMeasuredByRefusal({ ...byWei, is_final: true }, toCustomer, ownerOrAdmin)).toMatchObject({ status: 400 });
    expect(ownerOrAdmin).not.toHaveBeenCalled();
    expect(await finishedMeasuredByRefusal({ ...byWei, is_final: true }, toJess, ownerOrAdmin)).toMatchObject({ status: 403 });
    expect(ownerOrAdmin).toHaveBeenCalledTimes(1);
  });

  it("lets an Owner or Admin move it, never switch it", async () => {
    const yes = async () => true;
    expect(await finishedMeasuredByRefusal({ ...byWei, is_final: true }, toJess, yes)).toBeNull();
    expect(await finishedMeasuredByRefusal({ ...byWei, is_final: true }, toCustomer, yes)).toMatchObject({ status: 400 });
    expect(await finishedMeasuredByRefusal({ ...byCustomer, is_final: true }, toJess, yes)).toMatchObject({ status: 400 });
  });
});

const handFinished = { is_final: false, status: "held" };

describe("resultFinished", () => {
  it("is a submitted Result, or one Staff finished by hand (a status, never sent), never a Draft", () => {
    expect(resultFinished({ is_final: false, status: null })).toBe(false);
    expect(resultFinished({ is_final: true, status: null })).toBe(true);
    expect(resultFinished({ is_final: true, status: "held" })).toBe(true);
    for (const status of ["held", "assigned", "accepted", "awaiting_payment", "captured", "cancelled", "declined", "expired"]) {
      expect(resultFinished({ is_final: false, status }), status).toBe(true);
    }
  });

  it("agrees with what Result detail's answers say: Finished by Staff and Submitted are finished, a Draft is not", () => {
    for (const row of [{ is_final: false, status: null }, handFinished, { is_final: true, status: "captured" }]) {
      expect(resultFinished(row), answersLabel(row)).toBe(answersLabel(row) !== "Draft, not submitted yet");
    }
  });
});

describe("finishedMeasuredByRefusal on a Result Staff finished by hand", () => {
  it("refuses a move between Staff profiles to anyone but an Owner or Admin, and a switch to everyone", async () => {
    expect(await finishedMeasuredByRefusal({ ...byWei, ...handFinished }, toJess, async () => false)).toMatchObject({ status: 403 });
    expect(await finishedMeasuredByRefusal({ ...byWei, ...handFinished }, toJess, async () => true)).toBeNull();
    expect(await finishedMeasuredByRefusal({ ...byWei, ...handFinished }, toCustomer, async () => true)).toMatchObject({ status: 400 });
    expect(await finishedMeasuredByRefusal({ ...byCustomer, ...handFinished }, toJess, async () => true)).toMatchObject({ status: 400 });
  });
});

describe("measuredByLock", () => {
  it("on a Result Staff finished by hand, is locked for anyone but an Owner or Admin, who pick among Staff profiles", () => {
    expect(measuredByLock({ ...byWei, ...handFinished }, false)).toEqual({
      locked: true,
      staffOnly: false,
      note: "Finished by Staff, so only an Owner or Admin can change who measured.",
    });
    expect(measuredByLock({ ...byWei, ...handFinished }, true)).toEqual({
      locked: false,
      staffOnly: true,
      note: "Finished by Staff, so only another Staff profile can be picked: switching to the customer would change the measurement fee.",
    });
    expect(measuredByLock({ ...byCustomer, ...handFinished }, true)).toMatchObject({ locked: true, staffOnly: false });
  });

  it("is open, with no note, before the Result is sent", () => {
    expect(measuredByLock({ ...byWei, is_final: false }, false)).toEqual({ locked: false, staffOnly: false, note: null });
    expect(measuredByLock({ ...byCustomer, is_final: false }, true)).toEqual({ locked: false, staffOnly: false, note: null });
  });

  it("once sent, is locked as sent for anyone but an Owner or Admin", () => {
    expect(measuredByLock({ ...byWei, is_final: true }, false)).toEqual({
      locked: true,
      staffOnly: false,
      note: "Sent to the group, so it stays as sent.",
    });
  });

  it("once sent, an Owner or Admin picks among Staff profiles, and a customer's stays the customer's", () => {
    expect(measuredByLock({ ...byWei, is_final: true }, true)).toMatchObject({ locked: false, staffOnly: true });
    expect(measuredByLock({ ...byCustomer, is_final: true }, true)).toMatchObject({ locked: true, staffOnly: false });
    expect(measuredByLock({ ...byCustomer, is_final: true }, true).note).toMatch(/measurement fee/);
  });
});

describe("measuredByAsk, for a list that asks who measured before sending", () => {
  const nobody = { measured_by_type: null, measured_by_staff_id: null };

  it("a Draft takes any pick; a finished Result with nobody recorded is the customer's; one that names Staff but no profile is the Owner's or Admin's", () => {
    expect(measuredByAsk({ ...nobody, is_final: false, status: null })).toBe("any");
    expect(measuredByAsk({ ...nobody, ...handFinished })).toBe("customer");
    expect(measuredByAsk({ measured_by_type: "staff", measured_by_staff_id: null, ...handFinished })).toBe("owner_or_admin");
  });

  it("never answers with a change the server refuses for a custom role", async () => {
    const rows = [
      { ...nobody, is_final: false, status: null },
      { ...nobody, ...handFinished },
      { measured_by_type: "staff", measured_by_staff_id: null, ...handFinished },
    ];
    for (const row of rows) {
      for (const picked of [toJess, toCustomer]) {
        const answer = measuredByAnswer(row, picked);
        if (answer) expect(await finishedMeasuredByRefusal(row, answer, async () => false), JSON.stringify([row, picked])).toBeNull();
      }
    }
    expect(measuredByAnswer({ ...nobody, ...handFinished }, toJess)).toEqual(toCustomer);
    expect(measuredByAnswer({ ...nobody, is_final: false, status: null }, toJess)).toEqual(toJess);
  });
});
