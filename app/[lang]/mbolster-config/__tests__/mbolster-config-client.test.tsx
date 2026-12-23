// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { byLabel, click, settle, typeField, until, choose } from "@/components/block-editor/__tests__/dom";
import { holdCancelDraftKey } from "@/lib/configurator/hold-cancel-restore";

vi.mock("next/navigation", () => ({
  usePathname: () => "/en-sg/mbolster-config",
  useRouter: () => ({ push: () => undefined, replace: () => undefined, refresh: () => undefined }),
}));
vi.mock("next/dynamic", () => ({
  default: (loader: () => unknown) => {
    if (!/country-picker/.test(String(loader))) return () => null;
    return function CountryPicker({ id, value, codes, onChange }: { id: string; value: string; codes: string[]; onChange: (code: string) => void }) {
      return (
        <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
          {codes.map((code) => (
            <option key={code} value={code}>
              {code}
            </option>
          ))}
        </select>
      );
    };
  },
}));
vi.mock("@/components/spatial/xray-bolster", () => ({ XrayBolster: () => null }));
vi.mock("@/components/spatial/xray-section-dock", () => ({ XraySectionDock: () => null }));
vi.mock("@/components/configurator/config-image-upload", () => ({ ConfigImageUpload: () => null }));

const panelRenders = vi.hoisted(() => [] as { length: string; template: number | null; slots: number[] }[]);
const panelApplyLength = vi.hoisted(() => ({ current: null as null | ((next: "short" | "medium" | "long") => Promise<void>) }));
vi.mock("@/components/configurator/staff-assist-bolster-panel", () => ({
  StaffAssistBolsterPanel: ({
    length,
    placements,
    loadedTemplate,
    onApplyLength,
  }: {
    length: string;
    placements: { slot: number; itemId: number }[];
    loadedTemplate: { id: number } | null;
    onApplyLength: (next: "short" | "medium" | "long") => Promise<void>;
  }) => {
    panelApplyLength.current = onApplyLength;
    panelRenders.push({ length, template: loadedTemplate?.id ?? null, slots: placements.map((p) => p.itemId) });
    return <div data-assist-length={length} data-assist-template={loadedTemplate?.id ?? ""} />;
  },
}));

const { MbolsterConfigClient } = await import("../mbolster-config-client");
const { previewParts } = await import("../late-preview");
await previewParts.preload();
const { PAIRED_HANDOFF_KEY } = await import("@/lib/configurator/paired-mbolster");

const INFO = { h1: "Customise your Mbolster", lede: "", faqTitle: null, faqItems: [] };

const shippingMethod = (id: string, name: string) => ({
  id,
  slug: id,
  base_rate: 10,
  free_above: null,
  rate_source: "flat",
  content: { "en-US": { name } },
});
const SHIPPING: Record<string, ReturnType<typeof shippingMethod>[]> = {
  SG: [shippingMethod("sg-courier", "Singapore courier")],
  MY: [shippingMethod("my-post", "Malaysia post")],
};

const TEMPLATE_FOR: Record<string, { id: number; itemId: number }> = {
  short: { id: 10, itemId: 500 },
  medium: { id: 11, itemId: 501 },
  long: { id: 12, itemId: 502 },
};
const PRICE_FOR: Record<string, number> = { short: 130, medium: 80, long: 230 };
const CASE_FOR: Record<string, number> = { short: 6, medium: 7, long: 9 };

const recommendation = (length: string, recommended = length) => ({
  ok: true,
  product_type: "bolster",
  bolster_variant: length,
  recommended_bolster_variant: recommended,
  default_template_id: TEMPLATE_FOR[length].id,
  recommendation: { recommended_size: recommended, recommended_kind: "bolster", filling_lines: [], summary: "", explanation: "" },
  pillow_product: { id: 1, size: recommended, kind: "bolster" },
  variant: { id: `v-${length}`, product_id: "p1", price: PRICE_FOR[length], currency: "SGD" },
  components: {
    covers: [],
    cases: [
      { item_id: CASE_FOR[length], category: "case", name: "Linen case", stock_available: 5, unit_price: 0, base_quantity: 1 },
    ],
    protectors: [],
    packaging: [],
  },
  templates: [
    {
      id: TEMPLATE_FOR[length].id,
      name: `${length} mix`,
      lines: [],
      placements: [{ slot: 1, item_id: TEMPLATE_FOR[length].itemId }],
    },
  ],
  available_fillings: [],
  recommendation_record: { flow: "mbolster", size: recommended, templateId: TEMPLATE_FOR[recommended].id, flowRoute: null },
});

type Held = { url: string; answer: (body: unknown) => Promise<void> };
let held: Held[] = [];
let holdShipping = false;
let addonsFor: Record<string, unknown[]> = {};
let addonsGate: Promise<void> | null = null;
let addonsFailFor = new Set<string>();
let noTemplateFor = new Set<string>();
let customizeBodies: Array<{ length?: string; bolster_preferences: { height_cm: number } }> = [];
const answered = (body: unknown) => ({ ok: true, status: 200, json: async () => body });

beforeEach(() => {
  held = [];
  holdShipping = false;
  addonsFor = {};
  addonsGate = null;
  addonsFailFor = new Set();
  noTemplateFor = new Set();
  customizeBodies = [];
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.history.replaceState({}, "", "/en-sg/mbolster-config");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith("/api/shop/shipping?collect=1")) {
        const country = new URL(url, "http://x").searchParams.get("country") ?? "";
        if (!holdShipping) return answered({ rows: SHIPPING[country] ?? [] });
        return new Promise((resolve) => {
          held.push({ url, answer: (body) => act(async () => resolve(answered(body))) });
        });
      }
      if (url === "/api/shop/shipping/countries") return answered({ countries: ["SG", "MY"] });
      if (url === "/api/account/addresses") return answered({ signedIn: false, addresses: [] });
      if (url.startsWith("/api/results/addons")) {
        const length = new URL(url, "http://x").searchParams.get("length") ?? "";
        if (addonsGate) await addonsGate;
        if (addonsFailFor.has(length)) return { ok: false, status: 500, json: async () => ({ error: "down" }) };
        return answered({ addons: addonsFor[length] ?? [] });
      }
      if (url === "/api/shop/customize") {
        const body = JSON.parse(String(init?.body ?? "{}"));
        customizeBodies.push(body);
        const recommended = body.bolster_preferences.height_cm >= 180 ? "long" : "medium";
        const length = body.length ?? recommended;
        const served = recommendation(length, recommended);
        return answered(noTemplateFor.has(length) ? { ...served, templates: [], default_template_id: null } : served);
      }
      return answered({});
    }),
  );
});

let root: Root | null = null;
let host: HTMLElement;
const mount = async (node: ReactNode) => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root!.render(node));
  await settle();
};
afterEach(async () => {
  act(() => root?.unmount());
  root = null;
  host?.remove();
  await settle();
  vi.unstubAllGlobals();
});

const KEPT_RESULT = "0aaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const restoreToPreview = (country = "SG") => {
  window.localStorage.setItem("mbolster_config_session_id", KEPT_RESULT);
  window.localStorage.setItem(
    holdCancelDraftKey("mbolster"),
    JSON.stringify({
      v: 1,
      surface: "mbolster",
      step: "preview",
      responseId: KEPT_RESULT,
      heightUnit: "cm",
      heightCm: "170",
      sleepPosition: "side",
      selections: {
        selectedCover: null,
        selectedCase: null,
        selectedAddons: [],
        selectedShippingId: "",
        holdEmail: "",
        holdPhone: "",
        discoverySource: "",
        discoverySourceOther: "",
        notes: "",
        holdAddress: { recipient: "", line1: "", line2: "", city: "", postal_code: "", country },
      },
    }),
  );
};

const shippingButtons = () =>
  [...host.querySelectorAll("button")].filter((b) => b.querySelector("span.block.break-words"));
const shippingNames = () => shippingButtons().map((b) => b.querySelector("span.block.break-words")!.textContent);
const selectedShipping = () =>
  shippingButtons().find((b) => b.classList.contains("border-primary"))?.textContent ?? null;

const chooseCountry = async (code: string) => {
  const select = await until(() => host.querySelector<HTMLSelectElement>("#hold-country"));
  await until(() => select.querySelector(`option[value="${code}"]`));
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(select, code);
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
};

const heightInput = () => host.querySelector<HTMLInputElement>('input[inputmode="decimal"]')!;
const heightError = () =>
  [...host.querySelectorAll("p.text-destructive")].find((p) => p.textContent === "Enter a height between 31.5 and 98.42 in") ?? null;

describe("MbolsterConfigClient preview shipping", () => {
  it("lists the methods for the country picked last when an earlier country's answer lands after it", async () => {
    restoreToPreview("SG");
    holdShipping = true;
    await mount(<MbolsterConfigClient info={INFO} discoverySourceOptions={[]} />);
    await until(() => host.querySelector("#hold-country"));
    await until(() => held.length > 0 && held.every((h) => h.url.endsWith("country=SG")));

    await chooseCountry("MY");
    const my = await until(() => held.find((h) => h.url.endsWith("country=MY")));
    const sg = held.filter((h) => h.url.endsWith("country=SG"));

    await my.answer({ rows: SHIPPING.MY });
    for (const h of sg) await h.answer({ rows: SHIPPING.SG });
    await settle();

    expect(shippingNames()).toEqual(["Malaysia post"]);
    expect(selectedShipping()).toContain("Malaysia post");
  });

  it("shows none of the old country's methods, and selects none, while the new country's load", async () => {
    restoreToPreview("SG");
    await mount(<MbolsterConfigClient info={INFO} discoverySourceOptions={[]} />);
    await until(() => shippingNames().length > 0);
    expect(selectedShipping()).toContain("Singapore courier");

    holdShipping = true;
    await chooseCountry("MY");
    const my = await until(() => held.find((h) => h.url.endsWith("country=MY")));

    expect(shippingNames()).toEqual([]);
    expect(selectedShipping()).toBeNull();
    expect(host.querySelector('[role="status"]')?.textContent).toBe("Loading shipping methods…");

    await my.answer({ rows: SHIPPING.MY });
    await settle();
    expect(shippingNames()).toEqual(["Malaysia post"]);
    expect(selectedShipping()).toContain("Malaysia post");
  });

  it("keeps the picked method when the new country offers it too, but not while that country's list loads", async () => {
    const intl = shippingMethod("intl", "International courier");
    restoreToPreview("SG");
    holdShipping = true;
    await mount(<MbolsterConfigClient info={INFO} discoverySourceOptions={[]} />);
    await until(() => held.length > 0 && held.every((h) => h.url.endsWith("country=SG")));
    for (const h of held) await h.answer({ rows: [...SHIPPING.SG, intl] });
    await until(() => shippingNames().length === 2);
    await click(shippingButtons().find((b) => b.textContent?.includes("International courier"))!);
    expect(selectedShipping()).toContain("International courier");

    await chooseCountry("MY");
    const my = await until(() => held.find((h) => h.url.endsWith("country=MY")));
    expect(selectedShipping()).toBeNull();

    await my.answer({ rows: [...SHIPPING.MY, intl] });
    await settle();
    expect(shippingNames()).toEqual(["Malaysia post", "International courier"]);
    expect(selectedShipping()).toContain("International courier");
  });

  it("lists the restored country's methods when nothing races", async () => {
    restoreToPreview("MY");
    await mount(<MbolsterConfigClient info={INFO} discoverySourceOptions={[]} />);
    await until(() => shippingNames().length > 0);
    expect(shippingNames()).toEqual(["Malaysia post"]);
  });
});

describe("MbolsterConfigClient staff assist mix", () => {
  const pairedFromPillow = () => {
    window.history.replaceState({}, "", "/en-sg/mbolster-config?paired=1");
    window.sessionStorage.setItem(
      PAIRED_HANDOFF_KEY,
      JSON.stringify({
        v: 2,
        anchorId: "anchor-1",
        companionId: "companion-1",
        sleepPosition: "side",
        reason: "",
        configPath: "/mp-config",
        pillow: { label: "Mpillow", ballpark: 200, currency: "SGD" },
        bolster: { heightUnit: "cm", heightCm: "170" },
      }),
    );
  };
  const sizeAt = async (height: string) => {
    await until(() => heightInput());
    typeField(heightInput(), height);
    await click(byLabel("Continue")!);
    await until(() => host.querySelector("[data-assist-length]"));
    await settle();
  };

  it("seeds each length's suggested mix and never shows the old length's mix at the new length", async () => {
    panelRenders.length = 0;
    pairedFromPillow();
    await mount(<MbolsterConfigClient info={INFO} discoverySourceOptions={[]} staffAssist />);

    await sizeAt("170");
    expect(panelRenders.at(-1)).toEqual({ length: "medium", template: 11, slots: [501] });

    await click(byLabel("Back")!);
    await sizeAt("190");
    expect(panelRenders.at(-1)).toEqual({ length: "long", template: 12, slots: [502] });
    expect(panelRenders.filter((r) => r.length === "long" && r.slots.includes(501))).toEqual([]);
  });
});

describe("MbolsterConfigClient staff changes the length", () => {
  const camel = (itemId: number) => ({ item_id: itemId, name: "Camel", msrp: 25, currency: "SGD", size: null });
  const pairedAt170 = (bolster: Record<string, unknown> = {}) => {
    window.history.replaceState({}, "", "/en-sg/mbolster-config?paired=1");
    window.sessionStorage.setItem(
      PAIRED_HANDOFF_KEY,
      JSON.stringify({
        v: 2,
        anchorId: "anchor-1",
        companionId: "companion-1",
        sleepPosition: "side",
        reason: "",
        configPath: "/mp-config",
        pillow: { label: "Mpillow", ballpark: 200, currency: "SGD" },
        bolster: { heightUnit: "cm", heightCm: "170", addonIds: [185], addonQuantities: { 185: 2 }, ...bolster },
      }),
    );
  };
  const handoff = () => JSON.parse(window.sessionStorage.getItem(PAIRED_HANDOFF_KEY) ?? "null");
  const lengthCard = () => host.querySelector("[data-buy-flow-section=length]")?.textContent ?? "";
  const toPreview = async () => {
    await until(() => heightInput());
    typeField(heightInput(), "170");
    await click(byLabel("Continue")!);
    await until(() => host.querySelector("[data-assist-length]"));
    await settle();
  };
  const switchTo = async (length: "short" | "medium" | "long") => {
    await act(async () => panelApplyLength.current!(length));
    await settle();
    await settle();
  };

  beforeEach(() => {
    addonsFor = { medium: [camel(185)], long: [camel(186)] };
  });

  it("prices, cases, add-ons and the starting mix all follow the length Staff picks", async () => {
    panelRenders.length = 0;
    pairedAt170();
    await mount(<MbolsterConfigClient info={INFO} discoverySourceOptions={[]} staffAssist />);
    await toPreview();
    expect(panelRenders.at(-1)).toEqual({ length: "medium", template: 11, slots: [501] });
    expect(lengthCard()).toContain("SGD 80.00");
    expect(handoff().bolster).toMatchObject({ caseId: 7, addonIds: [185] });

    await switchTo("long");

    expect(customizeBodies.at(-1)).toMatchObject({ length: "long", bolster_preferences: { height_cm: 170 } });
    expect(panelRenders.at(-1)).toEqual({ length: "long", template: 12, slots: [502] });
    expect(lengthCard()).toContain("SGD 230.00");
    expect(lengthCard()).toContain("Medium is recommended for 170 cm");
    expect(handoff().bolster).toMatchObject({
      length: "long",
      caseId: 9,
      addonIds: [186],
      addonQuantities: { 186: 2 },
    });

    await click(byLabel("Add Mbolster")!);
    expect(handoff().choice.bolster).toMatchObject({
      suggestedLength: "long",
      preferenceLines: [{ item_id: 9, quantity: 1, category: "case" }],
      addonLines: [{ item_id: 186, quantity: 2 }],
    });
    expect(handoff().choice.summary.label).toBe("Mbolster · long");
  });

  it("keeps the picked length after a reload of the paired step", async () => {
    pairedAt170({ length: "long", caseId: 9 });
    const stored = handoff();
    window.sessionStorage.setItem(
      PAIRED_HANDOFF_KEY,
      JSON.stringify({
        ...stored,
        choice: {
          bolster: {
            responseId: "companion-1",
            suggestedLength: "long",
            measurements: { height_cm: 170, sleep_position: "side" },
            preferenceLines: [{ item_id: 9, quantity: 1, category: "case" }],
            addonLines: [],
          },
          summary: { label: "Mbolster · long", lines: [], ballpark: null, currency: "SGD" },
        },
      }),
    );
    panelRenders.length = 0;
    await mount(<MbolsterConfigClient info={INFO} discoverySourceOptions={[]} staffAssist />);
    await until(() => host.querySelector("[data-assist-length]"));
    await settle();

    expect(customizeBodies.at(-1)).toMatchObject({ length: "long" });
    expect(panelRenders.at(-1)?.length).toBe("long");
    expect(lengthCard()).toContain("SGD 230.00");
  });

  it("comes back at the picked length after a cancelled hold", async () => {
    restoreToPreview("SG");
    const key = holdCancelDraftKey("mbolster");
    window.localStorage.setItem(
      key,
      JSON.stringify({ ...JSON.parse(window.localStorage.getItem(key)!), bolsterLength: "long" }),
    );
    window.history.replaceState({}, "", "/en-sg/mbolster-config?hold_cancelled=1");
    await mount(<MbolsterConfigClient info={INFO} discoverySourceOptions={[]} staffAssist />);
    await until(() => lengthCard().includes("SGD 230.00"));

    expect(customizeBodies.at(-1)).toMatchObject({ length: "long" });
    expect(lengthCard()).toContain("Medium is recommended for 170 cm");
    expect(JSON.parse(window.localStorage.getItem(key)!).bolsterLength).toBe("long");
  });

  it("goes back to following the height once Staff picks the recommended length or the height changes", async () => {
    pairedAt170();
    await mount(<MbolsterConfigClient info={INFO} discoverySourceOptions={[]} staffAssist />);
    await toPreview();
    await switchTo("long");
    expect(handoff().bolster.length).toBe("long");

    await switchTo("medium");
    expect(handoff().bolster.length).toBeUndefined();
    expect(lengthCard()).toContain("Recommended for 170 cm");

    await switchTo("short");
    expect(handoff().bolster.length).toBe("short");
    await click(byLabel("Back")!);
    await toPreview();
    expect(customizeBodies.at(-1)?.length).toBeUndefined();
    expect(panelRenders.at(-1)?.length).toBe("medium");
    expect(handoff().bolster.length).toBeUndefined();
  });

  it("shows nothing of the new length, and cannot be added, until its add-ons have arrived too", async () => {
    pairedAt170();
    await mount(<MbolsterConfigClient info={INFO} discoverySourceOptions={[]} staffAssist />);
    await toPreview();
    let release!: () => void;
    addonsGate = new Promise((resolve) => (release = resolve));

    let switching!: Promise<void>;
    await act(async () => {
      switching = panelApplyLength.current!("long");
    });
    await settle();

    expect(customizeBodies.at(-1)).toMatchObject({ length: "long" });
    expect(lengthCard()).toContain("SGD 80.00");
    expect(byLabel("Add Mbolster")!.hasAttribute("disabled")).toBe(true);
    expect(handoff().bolster).toMatchObject({ caseId: 7, addonIds: [185] });
    expect(handoff().bolster.length).toBeUndefined();

    await act(async () => {
      release();
      await switching;
    });
    await settle();

    expect(lengthCard()).toContain("SGD 230.00");
    expect(byLabel("Add Mbolster")!.hasAttribute("disabled")).toBe(false);
    expect(handoff().bolster).toMatchObject({ length: "long", caseId: 9, addonIds: [186], addonQuantities: { 186: 2 } });
  });

  it("keeps the length, price and add-ons as they were when the new length's add-ons fail to load", async () => {
    pairedAt170();
    await mount(<MbolsterConfigClient info={INFO} discoverySourceOptions={[]} staffAssist />);
    await toPreview();
    addonsFailFor.add("long");

    await switchTo("long");

    expect(lengthCard()).toContain("SGD 80.00");
    expect(panelRenders.at(-1)?.length).toBe("medium");
    expect(handoff().bolster).toMatchObject({ caseId: 7, addonIds: [185], addonQuantities: { 185: 2 } });
    expect(handoff().bolster.length).toBeUndefined();
    expect(byLabel("Add Mbolster")!.hasAttribute("disabled")).toBe(false);
  });

  it("sends no add-on it cannot show when the add-ons fail to load", async () => {
    addonsFailFor.add("medium");
    pairedAt170();
    await mount(<MbolsterConfigClient info={INFO} discoverySourceOptions={[]} staffAssist />);
    await toPreview();

    expect(handoff().bolster.addonIds ?? []).toEqual([]);
    await click(byLabel("Add Mbolster")!);
    expect(handoff().choice.bolster.addonLines).toEqual([]);
  });

  it("loads a length's starting mix again after a visit to a length that has none", async () => {
    panelRenders.length = 0;
    noTemplateFor.add("long");
    pairedAt170();
    await mount(<MbolsterConfigClient info={INFO} discoverySourceOptions={[]} staffAssist />);
    await toPreview();
    expect(panelRenders.at(-1)).toEqual({ length: "medium", template: 11, slots: [501] });

    await switchTo("long");
    expect(panelRenders.at(-1)).toEqual({ length: "long", template: null, slots: [] });

    await switchTo("medium");
    expect(panelRenders.at(-1)).toEqual({ length: "medium", template: 11, slots: [501] });
  });

  it("calls a picked length chosen, not recommended, on the recommendation step", async () => {
    restoreToPreview("SG");
    window.history.replaceState({}, "", "/en-sg/mbolster-config?hold_cancelled=1");
    await mount(<MbolsterConfigClient info={INFO} discoverySourceOptions={[]} staffAssist />);
    await until(() => lengthCard().includes("SGD 80.00"));

    await switchTo("long");
    await click(byLabel("Back")!);
    await until(() => host.textContent?.includes("Chosen length"));

    expect(host.textContent).not.toContain("Recommended length");
    expect(host.textContent).toContain("Medium is recommended for your height");
    expect(host.textContent).toContain("SGD 230.00");
  });
});

describe("MbolsterConfigClient field errors", () => {
  const toHeightStep = async () => {
    await mount(<MbolsterConfigClient info={INFO} discoverySourceOptions={[]} />);
    await click(byLabel("Get Started")!);
    await until(() => heightInput());
  };

  it("shows the height error on Continue and drops it once the height is valid", async () => {
    await toHeightStep();
    typeField(heightInput(), "5");
    await click(byLabel("Continue")!);
    expect(heightError()).not.toBeNull();

    typeField(heightInput(), "66");
    await settle();
    expect(heightError()).toBeNull();
  });

  it("keeps a dropped error hidden when the answer turns invalid again, until the next Continue", async () => {
    await toHeightStep();
    typeField(heightInput(), "5");
    await click(byLabel("Continue")!);
    typeField(heightInput(), "66");
    typeField(heightInput(), "6");
    await settle();
    expect(heightError()).toBeNull();

    await click(byLabel("Continue")!);
    expect(heightError()).not.toBeNull();
  });

  it("clears the step's errors when the visitor leaves the step and comes back", async () => {
    await toHeightStep();
    typeField(heightInput(), "5");
    await click(byLabel("Continue")!);
    expect(heightError()).not.toBeNull();

    await click(byLabel("Back")!);
    await click(byLabel("Get Started")!);
    await until(() => heightInput());
    expect(heightInput().value).toBe("5");
    expect(heightError()).toBeNull();
  });
});

describe("MbolsterConfigClient review step: Staff pay at the counter, guests and partners take the hold", () => {
  const STUDIO = { id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", name: "Mpillow Studio", address: "1 Studio Rd" };
  const PARTNER = { code: "CLINIC1", name: "Clinic", logoUrl: null, description: null };
  const posted = (path: string) =>
    (fetch as unknown as { mock: { calls: [string, RequestInit?][] } }).mock.calls
      .filter(([url]) => String(url) === path)
      .map(([, init]) => JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>);

  const seedDraft = (id: string, email = "ada@example.com") => {
    window.localStorage.setItem("mbolster_config_session_id", id);
    window.localStorage.setItem(
      holdCancelDraftKey("mbolster"),
      JSON.stringify({
        v: 1,
        surface: "mbolster",
        step: "preview",
        responseId: id,
        heightUnit: "cm",
        heightCm: "170",
        sleepPosition: "side",
        selections: {
          selectedCover: null,
          selectedCase: 7,
          selectedAddons: [],
          selectedShippingId: "",
          holdEmail: email,
          holdPhone: "+65 9123 4567",
          discoverySource: "instagram",
          discoverySourceOther: "",
          notes: "",
          holdAddress: { recipient: "Ada", line1: "1 Road", line2: "", city: "Singapore", postal_code: "123456", country: "SG" },
        },
      }),
    );
  };

  beforeEach(() => {
    seedDraft(KEPT_RESULT);
    const earlier = fetch as unknown as (input: string, init?: RequestInit) => Promise<unknown>;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string, init?: RequestInit) => {
        const url = String(input);
        if (url === "/api/staff-orders/from-result") {
          return answered({
            ok: true,
            resultId: "r-1",
            order: { id: "o-1", order_number: "MP-1001", total: 90 },
            fulfilment: "self_collect",
            handOverOnPayment: true,
            link: { url: "https://mpillow.test/pay/t-1", expires_at: "2026-12-23T00:00:00Z" },
            emailed: { ok: true, sentTo: "ada@example.com" },
          });
        }
        if (url === "/api/shop/orders/o-1") return answered({ ok: true, row: { id: "o-1", status: "pending", paid_at: null } });
        if (url === "/api/results/hold") return answered({ ok: true, resultId: "r-1", accessToken: "tok", checkoutUrl: "#held" });
        return earlier(input, init);
      }),
    );
  });

  const press = async (label: string) => {
    const button = await until(() => {
      const b = byLabel(label) as HTMLButtonElement | null;
      return b && !b.disabled ? b : null;
    });
    await click(button);
    await settle(50);
  };

  it("Staff: Pay, Self-collect preselected with no address form, makes the Order with the mix, never a hold", async () => {
    await mount(<MbolsterConfigClient info={INFO} discoverySourceOptions={[]} staffAssist canTakePayment studios={[STUDIO]} />);
    await until(() => host.querySelector('[data-assist-template="11"]'));
    expect(host.querySelector('[data-fulfilment="self_collect"]')?.getAttribute("aria-checked")).toBe("true");
    expect(host.querySelector("#hold-country")).toBeNull();
    expect(byLabel("Send to customer’s phone")).toBeNull();

    await press("Pay");

    expect(posted("/api/results/hold")).toHaveLength(0);
    const [body] = posted("/api/staff-orders/from-result");
    expect(body).toMatchObject({ pay: "link", fulfilment: "self_collect", collectLocationId: STUDIO.id, productType: "bolster" });
    expect(body).not.toHaveProperty("shippingAddress");
    expect(body.assistFilling).toMatchObject({ placements: [{ item_id: 501 }] });
    await until(() => document.querySelector('svg[aria-label="Payment link QR code"]'));
  });

  it("Staff: Pay in-store makes the Order with pay in_store, shows no QR and forgets the device's Result", async () => {
    await mount(<MbolsterConfigClient info={INFO} discoverySourceOptions={[]} staffAssist canTakePayment studios={[STUDIO]} />);
    await until(() => host.querySelector('[data-assist-template="11"]'));

    await press("Pay in-store");

    const sent = posted("/api/staff-orders/from-result");
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ pay: "in_store", fulfilment: "self_collect", collectLocationId: STUDIO.id, productType: "bolster" });
    expect(document.querySelector('svg[aria-label="Payment link QR code"]')).toBeNull();
    expect(window.localStorage.getItem("mbolster_config_session_id")).toBeNull();
    expect((byLabel("Pay") as HTMLButtonElement).disabled).toBe(true);
  });

  it.each([
    ["Pay then Pay in-store", "Pay", "Pay in-store"],
    ["Pay in-store then Pay", "Pay in-store", "Pay"],
  ])("Staff: %s pressed together sends one request", async (_name, first, second) => {
    await mount(<MbolsterConfigClient info={INFO} discoverySourceOptions={[]} staffAssist canTakePayment studios={[STUDIO]} />);
    await until(() => host.querySelector('[data-assist-template="11"]'));
    const a = await until(() => {
      const b = byLabel(first) as HTMLButtonElement | null;
      return b && !b.disabled ? b : null;
    });
    const b = byLabel(second) as HTMLButtonElement;
    await act(async () => {
      a.click();
      b.click();
    });
    await settle(50);
    expect(posted("/api/staff-orders/from-result")).toHaveLength(1);
  });

  it.each([
    ["a guest", {}],
    ["a partner", { partner: PARTNER }],
    ["Staff who can see Results but not take payment (no orders permission)", { staffAssist: true, canTakePayment: false, studios: [] }],
  ])("%s keeps the card hold and no fulfilment choice", async (_who, props) => {
    await mount(<MbolsterConfigClient info={INFO} discoverySourceOptions={[]} {...props} />);
    await until(() => shippingNames().length > 0);
    expect(byLabel("Pay")).toBeNull();
    expect(byLabel("Pay in-store")).toBeNull();
    expect(host.querySelector("[data-fulfilment]")).toBeNull();

    await press(byLabel("Pre-order") ? "Pre-order" : "Proceed");

    expect(posted("/api/staff-orders/from-result")).toHaveLength(0);
    expect(posted("/api/results/hold")).toHaveLength(1);
  });

  describe("a discount on an add-on line", () => {
    const CASE = "Spare camel case";
    const summary = (label: string) =>
      [...host.querySelectorAll("*")].find((e) => e.children.length === 0 && e.textContent === label)?.parentElement?.textContent ?? null;
    beforeEach(() => {
      addonsFor.medium = [{ item_id: 51, name: CASE, msrp: 40, currency: "SGD", group: "Spare bolster cases" }];
    });
    const giveHalf = async () => {
      await click(await until(() => byLabel(`One more ${CASE}`)));
      await choose(byLabel(`More for ${CASE}`)!, "Add discount…");
      await typeField(host.querySelector<HTMLInputElement>("#addon-discount-51")!, "50");
      await click(byLabel("Apply")!);
    };

    it("Staff: comes off the total, shows as Line discounts, is sent, and survives a reload", async () => {
      const staff = <MbolsterConfigClient info={INFO} discoverySourceOptions={[]} staffAssist canTakePayment studios={[STUDIO]} />;
      await mount(staff);
      await until(() => host.querySelector('[data-assist-template="11"]'));
      await giveHalf();
      expect(summary("Line discounts")).toContain("− SGD 20.00");
      expect(summary("Total (before tax)")).toContain("SGD 100.00");

      act(() => root?.unmount());
      host.remove();
      await mount(staff);
      await until(() => host.querySelector('[data-addon-row="51"] s'));
      await until(() => host.querySelector('[data-assist-template="11"]'));
      await press("Pay in-store");
      expect(posted("/api/staff-orders/from-result")[0].addonLines).toEqual([
        { item_id: 51, quantity: 1, discount: { kind: "percent", value: 50 } },
      ]);
    });

    it("a customer has no menu", async () => {
      await mount(<MbolsterConfigClient info={INFO} discoverySourceOptions={[]} />);
      await click(await until(() => byLabel(`One more ${CASE}`)));
      expect(byLabel(`More for ${CASE}`)).toBeNull();
    });
  });

  describe("one customisation is one Result however often Pay is pressed", () => {
    const SESSION_KEY = "mbolster_config_session_id";
    const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
    const answerFromResult = (answers: Array<{ status: number; body: unknown }>) => {
      const earlier = fetch as unknown as (input: string, init?: RequestInit) => Promise<unknown>;
      vi.stubGlobal(
        "fetch",
        vi.fn(async (input: string, init?: RequestInit) => {
          if (String(input) !== "/api/staff-orders/from-result" || answers.length === 0) return earlier(input, init);
          const { status, body } = answers.shift()!;
          return { ok: status < 300, status, json: async () => body };
        }),
      );
    };
    const staffPays = () => (
      <MbolsterConfigClient info={INFO} discoverySourceOptions={[]} staffAssist canTakePayment studios={[STUDIO]} />
    );

    it("a retry after a failed Order sends the same Result id, and the device keeps it", async () => {
      answerFromResult([{ status: 500, body: { error: "Stripe is down", resultId: "server-made" } }]);
      await mount(staffPays());
      await until(() => host.querySelector('[data-assist-template="11"]'));

      await press("Pay");
      await press("Pay");

      const [first, second] = posted("/api/staff-orders/from-result");
      expect(first.responseId).toMatch(UUID);
      expect(second.responseId).toBe(first.responseId);
      expect(window.localStorage.getItem(SESSION_KEY)).toBe(first.responseId);
    });

    const R1 = "11111111-1111-4111-8111-111111111111";
    const waitingOn = () => {
      seedDraft(R1);
      const earlier = fetch as unknown as (input: string, init?: RequestInit) => Promise<unknown>;
      vi.stubGlobal(
        "fetch",
        vi.fn(async (input: string, init?: RequestInit) =>
          String(input).startsWith(`/api/mp-config/responses/${R1}`)
            ? answered({ response: { id: R1, is_final: true, awaiting_card: false, awaiting_payment: true, waiting_order_id: "o-1" } })
            : earlier(input, init),
        ),
      );
    };
    const panel = () => document.querySelector("[data-waiting-order]");
    const remount = async () => {
      act(() => root?.unmount());
      host.remove();
      await mount(staffPays());
    };

    it("after a reload, a Result whose Order waits for payment shows that Order, not an editable review step", async () => {
      waitingOn();
      await mount(staffPays());
      await until(() => panel());
      expect(panel()?.textContent).toContain("An order is waiting for payment");
      expect(panel()?.querySelector("a")?.getAttribute("href")).toBe("/en-sg/settings/orders/o-1");
      expect(document.body.style.pointerEvents).toBe("none");
      expect(window.localStorage.getItem(SESSION_KEY)).toBe(R1);
      expect(byLabel("Pay")).toBeNull();
    });

    it("Start a new customisation forgets the waiting Result and its draft, so the next Pay is a new Result", async () => {
      waitingOn();
      await mount(staffPays());
      const startNew = await until(() =>
        [...(panel()?.querySelectorAll("button") ?? [])].find((b) => b.textContent === "Start a new customisation") ?? null,
      );
      await click(startNew);
      expect(window.localStorage.getItem(SESSION_KEY)).toBeNull();
      expect(window.localStorage.getItem(holdCancelDraftKey("mbolster"))).toBeNull();

      await remount();
      const fresh = window.localStorage.getItem(SESSION_KEY);
      expect(fresh).toMatch(UUID);
      expect(fresh).not.toBe(R1);
      expect(panel()).toBeNull();

      seedDraft(fresh!, "bea@example.com");
      await remount();
      await until(() => host.querySelector('[data-assist-template="11"]'));
      await press("Pay");

      const [body] = posted("/api/staff-orders/from-result");
      expect(body.email).toBe("bea@example.com");
      expect(body.responseId).toBe(fresh);
    });

    it("a browser without crypto.randomUUID still gets a valid Result id", async () => {
      window.localStorage.clear();
      const real = globalThis.crypto;
      vi.stubGlobal("crypto", { getRandomValues: (b: Uint8Array) => real.getRandomValues(b) });
      await mount(staffPays());
      expect(window.localStorage.getItem(SESSION_KEY)).toMatch(UUID);
    });
  });

  describe("the next customer on the same device", () => {
    const A = "22222222-2222-4222-8222-222222222222";
    const SESSION_KEY = "mbolster_config_session_id";
    const answerCheck = (answer: () => unknown) => {
      const earlier = fetch as unknown as (input: string, init?: RequestInit) => Promise<unknown>;
      vi.stubGlobal(
        "fetch",
        vi.fn(async (input: string, init?: RequestInit) =>
          String(input).startsWith(`/api/mp-config/responses/${A}`) ? answer() : earlier(input, init),
        ),
      );
    };
    const step = () => host.querySelector("[data-step]")?.getAttribute("data-step");
    const showsPrevious = () => [...document.querySelectorAll("input")].some((i) => i.value === "ada@example.com");
    const staff = () => <MbolsterConfigClient info={INFO} discoverySourceOptions={[]} staffAssist canTakePayment studios={[STUDIO]} />;

    it("starts at Welcome with nothing of the previous customer once their Result was submitted", async () => {
      seedDraft(A);
      window.localStorage.setItem("mbolster_config_v4", JSON.stringify({ step: "preview", heightUnit: "cm", heightCm: "170", sleepPosition: "side" }));
      answerCheck(() => answered({ response: { id: A, is_final: true, awaiting_card: false, awaiting_payment: false } }));
      await mount(staff());
      await until(() => (window.localStorage.getItem(SESSION_KEY) !== A ? true : null));
      await settle(50);
      expect(step()).toBe("welcome");
      expect(showsPrevious()).toBe(false);
      expect(window.localStorage.getItem(holdCancelDraftKey("mbolster"))).toBeNull();
      expect(JSON.parse(window.localStorage.getItem("mbolster_config_v4") ?? "{}").heightCm ?? "").toBe("");
    });

    it("a mount check that fails starts a new Result instead of keeping the stored one", async () => {
      seedDraft(A);
      answerCheck(() => ({ ok: false, status: 500, json: async () => ({ error: "down" }) }));
      await mount(staff());
      const fresh = await until(() => {
        const id = window.localStorage.getItem(SESSION_KEY);
        return id && id !== A ? id : null;
      });
      expect(fresh).toMatch(/^[0-9a-f-]{36}$/);
      await settle(50);
      expect(step()).toBe("welcome");
    });

    it("still restores the review step after a reload while the Result is a draft", async () => {
      seedDraft(A);
      answerCheck(() => answered({ response: { id: A, is_final: false } }));
      await mount(staff());
      await until(() => byLabel("Pay"));
      expect(window.localStorage.getItem(SESSION_KEY)).toBe(A);
      expect(showsPrevious()).toBe(true);
    });
  });
});
