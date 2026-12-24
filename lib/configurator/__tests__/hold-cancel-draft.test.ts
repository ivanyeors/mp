import { expect, it } from "vitest";

import { holdCancelDraftKey, resultOfHoldCancelDraft } from "@/lib/configurator/hold-cancel-draft";

const storing = (value: string | null) => ({ getItem: (key: string) => (key === holdCancelDraftKey("mbolster") ? value : null) });

it("reads whose Result the kept copy is, and nothing from a copy that does not say", () => {
  expect(resultOfHoldCancelDraft(storing('{"v":1,"responseId":"r1"}'), "mbolster")).toBe("r1");
  expect(resultOfHoldCancelDraft(storing('{"v":1,"responseId":"r1"}'), "mp-full")).toBeNull();
  for (const kept of [null, "", "{", "null", "7", '{"v":1}', '{"responseId":null}', '{"responseId":5}']) {
    expect(resultOfHoldCancelDraft(storing(kept), "mbolster")).toBeNull();
  }
});
