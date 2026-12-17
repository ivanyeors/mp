// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import "@/components/block-editor/__tests__/dom";

import { MeasuredBySelect } from "@/components/results/measured-by-select";
import { measuredByValue } from "@/lib/results/measured-by";
import { ResultMeasurementsCard } from "../[id]/result-measurements-card";
import type { MeasurementData } from "../[id]/result-detail-client";

const DRAFT: MeasurementData = {
  name: "Tan",
  gender: "",
  ageGroup: "",
  bloodPressureLevel: "",
  earDiscomfortSideSleep: "",
  bedFirmness: "",
  acidReflux: "",
  shoulderLength: "41",
  neckToBack: "",
  headToBack: "",
  neckLength: "",
};

const STAFF = [
  { id: "00000000-0000-4000-8000-00000000a001", name: "Wei", memberId: "m1" },
  { id: "00000000-0000-4000-8000-00000000a002", name: "Old hand", memberId: "m1", archivedAt: "2026-01-01T00:00:00Z" },
];

let host: HTMLDivElement;
let root: Root;
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const mount = (row: { measured_by_type: string | null; measured_by_staff_id: string | null }, isFinal: boolean) => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() =>
    root.render(
      <ResultMeasurementsCard
        draft={DRAFT}
        setDraft={() => {}}
        forSomeoneElse={false}
        isFinal={isFinal}
        suggestionLoading={false}
        deleting={false}
        saving={false}
        onRefreshSuggestion={() => {}}
        measuredBy={
          <MeasuredBySelect id="measured-by" value={measuredByValue(row)} staff={STAFF} disabled={isFinal} onChange={() => {}} />
        }
        measuredByLocked={isFinal}
      />,
    ),
  );
  const label = [...host.querySelectorAll("label")].find((l) => l.textContent === "Measured by");
  const trigger = host.querySelector<HTMLButtonElement>("#measured-by");
  return { label, trigger };
};

describe("Measured by on the Result page", () => {
  it("is a labelled field that asks who measured when nobody is chosen", () => {
    const { label, trigger } = mount({ measured_by_type: null, measured_by_staff_id: null }, false);
    expect(label?.htmlFor).toBe("measured-by");
    expect(trigger?.textContent).toContain("Who measured?");
    expect(trigger?.disabled).toBe(false);
  });

  it("shows the staff member chosen, and stays as sent once the Result was sent to the group", () => {
    const { trigger } = mount({ measured_by_type: "staff", measured_by_staff_id: STAFF[0]!.id }, true);
    expect(trigger?.textContent).toContain("Wei");
    expect(trigger?.disabled).toBe(true);
    expect(host.textContent).toContain("Sent to the group, so it stays as sent.");
  });

  it("reads by user", () => {
    const { trigger } = mount({ measured_by_type: "by_user", measured_by_staff_id: null }, false);
    expect(trigger?.textContent).toContain("by user");
  });
});
