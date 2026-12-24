import { describe, expect, it } from "vitest";

import { isHoldCancelledQuery } from "@/lib/configurator/hold-cancel-draft";
import { PAIRED_MBOLSTER_PATH, opensPairedBolster, opensPairedDetails, pairedDetailsPath } from "@/lib/configurator/paired-handoff";
import { returnsToBolster, returnsToPillow } from "@/lib/configurator/returning";

const SEARCHES = [
  "",
  "hold_cancelled=1",
  "hold_cancelled=1&hold_cancelled=1",
  "hold_cancelled=0",
  "hold_cancelled=true",
  "paired=details",
  "paired=details&paired=1",
  "paired=1",
  "paired=1&partner=abc",
  "paired=",
  "draft=d&token=t",
];

const asPageGetsIt = (search: string) => {
  const params = new URLSearchParams(search);
  return Object.fromEntries([...new Set(params.keys())].map((name) => [name, params.getAll(name).length > 1 ? params.getAll(name) : params.get(name)!]));
};

describe("a page waits for the review code exactly when its client will read with it", () => {
  it.each(SEARCHES)("%s", (search) => {
    const query = asPageGetsIt(search);
    expect(returnsToPillow(query)).toBe(isHoldCancelledQuery(search) || opensPairedDetails(search));
    expect(returnsToBolster(query)).toBe(isHoldCancelledQuery(search) || opensPairedBolster(search));
  });

  it("covers the addresses the shop itself sends visitors to", () => {
    const queryOf = (path: string) => asPageGetsIt(path.split("?")[1]!);
    expect(returnsToPillow(queryOf(pairedDetailsPath("/mp-config")))).toBe(true);
    expect(returnsToBolster(queryOf(PAIRED_MBOLSTER_PATH))).toBe(true);
    expect(returnsToPillow(queryOf("/mp-config?hold_cancelled=1"))).toBe(true);
    expect(returnsToPillow({})).toBe(false);
    expect(returnsToBolster({ partner: "abc", paired: undefined })).toBe(false);
  });
});
