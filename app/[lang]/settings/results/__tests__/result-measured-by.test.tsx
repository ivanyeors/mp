// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";

import "@/components/block-editor/__tests__/dom";

import { MeasuredByField } from "@/components/results/measured-by-select";
import type { MeasuringStaff } from "@/lib/results/measured-by";
import { ResultMeasuredByCard } from "../[id]/result-measured-by-card";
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

const STAFF: MeasuringStaff[] = [
  { id: "00000000-0000-4000-8000-00000000a001", name: "Wei", memberId: "m1" },
  { id: "00000000-0000-4000-8000-00000000a002", name: "Old hand", memberId: "m1", archivedAt: "2026-01-01T00:00:00Z" },
];

let host: HTMLDivElement;
let root: Root;
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

type Row = { measured_by_type: string | null; measured_by_staff_id: string | null };

const field = (row: Row, isFinal: boolean, staff: MeasuringStaff[] | null) => (
  <MeasuredByField id="measured-by" row={row} staff={staff} disabled={isFinal} onChange={() => {}} />
);

const found = () => {
  const label = [...host.querySelectorAll("label")].find((l) => l.textContent === "Measured by");
  const trigger = host.querySelector<HTMLButtonElement>("button#measured-by");
  return { label, trigger };
};

const render = (node: React.ReactNode) => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root.render(node));
  return found();
};

const mount = (row: Row, isFinal: boolean, staff: MeasuringStaff[] | null = STAFF) => {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() =>
    root.render(
      <ResultMeasurementsCard
        draft={DRAFT}
        setDraft={() => {}}
        forSomeoneElse={false}
        answers={isFinal ? "Submitted" : "Draft, not submitted yet"}
        suggestionLoading={false}
        deleting={false}
        saving={false}
        onRefreshSuggestion={() => {}}
        measuredBy={field(row, isFinal, staff)}
        measuredByNote={isFinal ? "Sent to the group, so it stays as sent." : null}
      />,
    ),
  );
  return found();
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

  it("is on an Mbolster's Result page too, which has no Measurements card", () => {
    const { label, trigger } = render(
      <ResultMeasuredByCard note={null}>{field({ measured_by_type: null, measured_by_staff_id: null }, false, STAFF)}</ResultMeasuredByCard>,
    );
    expect(label?.htmlFor).toBe("measured-by");
    expect(trigger?.textContent).toContain("Who measured?");
  });

  it("shows the stored value read-only when the staff list did not load, rather than a select reading by user", () => {
    const { trigger } = mount({ measured_by_type: "staff", measured_by_staff_id: STAFF[0]!.id }, false, null);
    expect(trigger).toBeNull();
    const shown = host.querySelector("#measured-by")?.textContent ?? "";
    expect(shown).toContain("A staff member");
    expect(shown).toContain("The staff list did not load");
    expect(shown).not.toContain("by user");
  });

  it("shows the stored value read-only when the measurer's profile is gone", () => {
    const { trigger } = mount({ measured_by_type: "staff", measured_by_staff_id: "00000000-0000-4000-8000-00000000dead" }, false);
    expect(trigger).toBeNull();
    expect(host.querySelector("#measured-by")?.textContent).toContain("A staff profile that no longer exists");
  });
});
