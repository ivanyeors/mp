// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import "@/components/block-editor/__tests__/dom";

import { MEASUREMENT_UNIT_KEY } from "@/hooks/use-measurement-unit";
import { ResultMeasurementsCard } from "../[id]/result-measurements-card";
import type { MeasurementData } from "../[id]/result-detail-client";

const SEED: MeasurementData = {
  name: "Tan",
  gender: "",
  ageGroup: "",
  bloodPressureLevel: "",
  earDiscomfortSideSleep: "",
  bedFirmness: "",
  acidReflux: "",
  shoulderLength: "41",
  neckToBack: "41.334",
  headToBack: "",
  neckLength: "abc",
};

function Harness() {
  const [draft, setDraft] = useState<MeasurementData>(SEED);
  return (
    <>
      <output id="draft">{JSON.stringify(draft)}</output>
      <ResultMeasurementsCard
        draft={draft}
        setDraft={setDraft}
        forSomeoneElse={false}
        answers="Draft, not submitted yet"
        suggestionLoading={false}
        deleting={false}
        saving={false}
        onRefreshSuggestion={() => {}}
        onDelete={() => {}}
      />
    </>
  );
}

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  window.localStorage.clear();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root.render(<Harness />));
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const latest = (): MeasurementData => JSON.parse(host.querySelector("#draft")!.textContent!);

const tab = (name: string) =>
  [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((t) => t.textContent === name)!;

const pick = (name: string) =>
  act(() => {
    tab(name).dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
  });

const input = (labelStart: string) => {
  const label = [...host.querySelectorAll("label")].find((l) => l.textContent?.startsWith(labelStart));
  if (!label) throw new Error(`no label ${labelStart}`);
  return { label: label.textContent, el: host.querySelector<HTMLInputElement>(`#${CSS.escape(label.htmlFor)}`)! };
};

const type = (el: HTMLInputElement, value: string) =>
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });

describe("ResultMeasurementsCard unit toggle", () => {
  it("names the toggle and starts in cm", () => {
    expect(host.querySelector('[role="tablist"]')?.getAttribute("aria-label")).toBe("Measurement unit");
    expect(tab("cm").getAttribute("aria-selected")).toBe("true");
    expect(input("Shoulder length").label).toBe("Shoulder length (cm)");
    expect(input("Shoulder length").el.value).toBe("41");
  });

  it("switches the four labels and values to inches", () => {
    pick("in");
    expect(tab("in").getAttribute("aria-selected")).toBe("true");
    expect(input("Shoulder length").label).toBe("Shoulder length (in)");
    expect(input("Neck to back").label).toBe("Neck to back (in)");
    expect(input("Head to back").label).toBe("Head to back (in)");
    expect(input("Neck length").label).toBe("Neck length (in)");
    expect(input("Shoulder length").el.value).toBe("16.14");
    expect(input("Neck to back").el.value).toBe("16.27");
    expect(input("Head to back").el.value).toBe("");
    expect(input("Neck length").el.value).toBe("abc");
    expect(window.localStorage.getItem(MEASUREMENT_UNIT_KEY)).toBe("in");
  });

  it("leaves untouched values exactly as stored through cm -> in -> cm", () => {
    pick("in");
    expect(latest()).toEqual(SEED);
    pick("cm");
    expect(latest()).toEqual(SEED);
    expect(input("Neck to back").el.value).toBe("41.334");
  });

  it("stores what Staff type in inches as cm, keeping the typed text on screen", () => {
    pick("in");
    type(input("Shoulder length").el, "16.");
    expect(input("Shoulder length").el.value).toBe("16.");
    type(input("Shoulder length").el, "16");
    expect(latest().shoulderLength).toBe("40.64");
    expect(latest().neckToBack).toBe("41.334");
    pick("cm");
    expect(input("Shoulder length").el.value).toBe("40.64");
  });

  it("restores the loaded cm string when an inch edit is typed back to the shown value", () => {
    pick("in");
    const neck = input("Neck to back").el;
    expect(neck.value).toBe("16.27");
    type(neck, "16.2");
    expect(latest().neckToBack).toBe("41.15");
    type(neck, "16.27");
    expect(latest().neckToBack).toBe("41.334");
  });

  it("reads typing as the new unit when another tab switches it", () => {
    type(input("Shoulder length").el, "41.5");
    expect(latest().shoulderLength).toBe("41.5");
    act(() => {
      window.localStorage.setItem(MEASUREMENT_UNIT_KEY, "in");
      window.dispatchEvent(new StorageEvent("storage", { key: MEASUREMENT_UNIT_KEY, newValue: "in" }));
    });
    expect(input("Shoulder length").label).toBe("Shoulder length (in)");
    expect(input("Shoulder length").el.value).toBe("16.34");
    type(input("Shoulder length").el, "16");
    expect(latest().shoulderLength).toBe("40.64");
  });
});
