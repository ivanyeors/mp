// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useSavedShippingPrefill, type HoldShippingAddress } from "../saved-address-select";

const STAFF_LOGIN = {
  ok: true,
  signedIn: true,
  email: "staff@studio.test",
  addresses: [{ id: "a1", recipient: "Staff Home", line1: "1 Staff Road", line2: null, city: "Singapore", state: null, postal_code: "111111", country: "SG" }],
};

function Probe({ deviceBelongsToShopper }: { deviceBelongsToShopper: boolean }) {
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState<HoldShippingAddress>({ recipient: "", line1: "", line2: "", city: "", postal_code: "", country: "SG" });
  const { signedIn, savedAddresses } = useSavedShippingPrefill(setEmail, setAddress, deviceBelongsToShopper);
  return <output>{JSON.stringify({ email, recipient: address.recipient, signedIn, saved: savedAddresses.length })}</output>;
}

let root: Root;
let host: HTMLElement;
const fetchMock = vi.fn(async () => ({ json: async () => STAFF_LOGIN }));

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
});

async function shown(deviceBelongsToShopper: boolean) {
  await act(async () => {
    root.render(<Probe deviceBelongsToShopper={deviceBelongsToShopper} />);
  });
  await act(async () => {});
  return JSON.parse(host.textContent ?? "{}");
}

describe("useSavedShippingPrefill", () => {
  it("fills the shopper's own email and address on their own device", async () => {
    expect(await shown(true)).toEqual({ email: "staff@studio.test", recipient: "Staff Home", signedIn: true, saved: 1 });
  });

  it("never reads the login's account on a device that is not the shopper's", async () => {
    expect(await shown(false)).toEqual({ email: "", recipient: "", signedIn: false, saved: 0 });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("both configurators on a Staff device", () => {
  const cases = [
    ["mp-config", /useSavedShippingPrefill\(setHoldEmail, setHoldAddress, !\(assisted \|\| staffDevice\)\)/],
    ["mbolster-config", /useSavedShippingPrefill\(setHoldEmail, setHoldAddress, !staffDevice\)/],
  ] as const;

  it.each(cases)("%s keeps the login's contact out of the buyer's fields, whatever the Member's permissions", (surface, call) => {
    expect(readFileSync(`app/[lang]/${surface}/${surface}-client.tsx`, "utf8")).toMatch(call);
    expect(readFileSync(`app/[lang]/${surface}/page.tsx`, "utf8")).toMatch(/staffDevice=\{Boolean\(staffCtx\)\}/);
  });

  it.each(cases)("%s clears the last shopper's contact when a new session starts", (surface) => {
    const src = readFileSync(`app/[lang]/${surface}/${surface}-client.tsx`, "utf8");
    const reset = src.slice(src.indexOf(surface === "mp-config" ? "const resetMeasurementState = () => {" : "const reset = () => {"));
    const body = reset.slice(0, reset.indexOf("\n  };"));
    for (const cleared of ['setHoldEmail("")', 'setHoldPhone("")', 'setHoldNotes("")', "handleSelectAddress(NEW_ADDRESS)"]) {
      expect(body).toContain(cleared);
    }
  });
});
