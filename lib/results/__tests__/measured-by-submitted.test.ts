import { describe, expect, it, vi } from "vitest";
import { measuredByChange, measuredByLock, submittedMeasuredByRefusal, type MeasuredBy } from "@/lib/results/measured-by";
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

describe("submittedMeasuredByRefusal", () => {
  it("asks who the caller is only for a move between Staff profiles on a submitted Result", async () => {
    const ownerOrAdmin = vi.fn(async () => false);
    expect(await submittedMeasuredByRefusal({ ...byWei, is_final: false }, toCustomer, ownerOrAdmin)).toBeNull();
    expect(await submittedMeasuredByRefusal({ ...byWei, is_final: true }, { type: "staff", staffId: WEI }, ownerOrAdmin)).toBeNull();
    expect(await submittedMeasuredByRefusal({ ...byWei, is_final: true }, toCustomer, ownerOrAdmin)).toMatchObject({ status: 400 });
    expect(ownerOrAdmin).not.toHaveBeenCalled();
    expect(await submittedMeasuredByRefusal({ ...byWei, is_final: true }, toJess, ownerOrAdmin)).toMatchObject({ status: 403 });
    expect(ownerOrAdmin).toHaveBeenCalledTimes(1);
  });

  it("lets an Owner or Admin move it, never switch it", async () => {
    const yes = async () => true;
    expect(await submittedMeasuredByRefusal({ ...byWei, is_final: true }, toJess, yes)).toBeNull();
    expect(await submittedMeasuredByRefusal({ ...byWei, is_final: true }, toCustomer, yes)).toMatchObject({ status: 400 });
    expect(await submittedMeasuredByRefusal({ ...byCustomer, is_final: true }, toJess, yes)).toMatchObject({ status: 400 });
  });
});

describe("measuredByLock", () => {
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
