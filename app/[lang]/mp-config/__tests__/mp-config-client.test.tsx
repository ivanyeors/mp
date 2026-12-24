// @vitest-environment jsdom
import { StrictMode, act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { byLabel, choose, click, settle, typeField, until } from "@/components/block-editor/__tests__/dom";
import type { DraftAnswers } from "@/lib/configurator/continue-draft";
import { holdCancelDraftKey } from "@/lib/configurator/hold-cancel-restore";

vi.mock("next/navigation", () => ({
  usePathname: () => "/en-sg/mp-config",
  useRouter: () => ({ push: () => undefined, replace: () => undefined, refresh: () => undefined }),
}));
vi.mock("next/image", () => ({ default: ({ alt }: { alt: string }) => <span data-image={alt} /> }));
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
vi.mock("@/components/ui/shadcn-io/retro-grid", () => ({ RetroGrid: () => null }));
vi.mock("@/components/spatial/xray-pillow", () => ({ XrayPillow: () => null }));
vi.mock("@/components/spatial/xray-pack-list", () => ({ XrayPackList: () => null }));
vi.mock("@/components/spatial/xray-section-dock", () => ({ XraySectionDock: () => null }));
vi.mock("@/components/spatial/xray-cross-section", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/spatial/xray-cross-section")>()),
  XrayCrossSection: () => null,
}));
vi.mock("@/components/configurator/config-image-upload", () => ({ ConfigImageUpload: () => null }));

const panelRenders = vi.hoisted(() => [] as { template: number | null; items: number[] }[]);
type PanelProps = import("react").ComponentProps<typeof import("@/components/configurator/staff-assist-panel").StaffAssistPanel>;
const panel = vi.hoisted(() => ({ props: null as unknown }));
vi.mock("@/components/configurator/staff-assist-panel", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/configurator/staff-assist-panel")>()),
  StaffAssistPanel: (props: PanelProps) => {
    const { placements, loadedTemplate } = props;
    panel.props = props;
    panelRenders.push({ template: loadedTemplate?.id ?? null, items: placements.map((p) => p.itemId) });
    return <div data-assist-template={loadedTemplate?.id ?? ""} />;
  },
}));

const { MpConfigClient } = await import("../mp-config-client");
const { previewParts } = await import("../late-preview");
await previewParts.preload();

const INFO = { h1: "Customise your Mpillow", lede: "", faqTitle: null, faqItems: [] };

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

const option = (item_id: number, category: string, name: string) => ({
  item_id,
  category,
  name,
  stock_available: 5,
  unit_price: 0,
  base_quantity: 1,
});
const RECOMMENDATION = {
  ok: true,
  product_type: "pillow",
  recommendation: { recommended_size: "M", recommended_kind: "premium", filling_lines: [], summary: "", explanation: "" },
  pillow_product: { id: 1, size: "M", kind: "premium" },
  variant: { id: "v1", product_id: "p1", price: 200, currency: "SGD" },
  components: {
    covers: [option(3, "cover", "Cotton cover")],
    cases: [option(4, "case", "Linen case")],
    protectors: [],
    packaging: [],
  },
  templates: [],
  available_fillings: [],
  recommendation_record: null,
};

const ANSWERS: Partial<DraftAnswers> = {
  name: "Mei",
  gender: "female",
  ageGroup: "25-34",
  bloodPressureLevel: "normal",
  earDiscomfortSideSleep: "no",
  bedFirmness: "medium",
  acidReflux: "no",
  sleepPainAreas: ["none"],
  sleepPositionType: ["side"],
  usesBolster: "no",
};
const MEASURED = { ...ANSWERS, shoulderLength: "40", neckToBack: "10", headToBack: "12", neckLength: "9" };

type Held = { url: string; answer: (body: unknown) => Promise<void> };
let held: Held[] = [];
let holdShipping = false;
let addonsOffered: unknown[] = [];
let recommendationRecord: Record<string, unknown> | null = null;
const answered = (body: unknown) => ({ ok: true, status: 200, json: async () => body });

beforeEach(() => {
  held = [];
  holdShipping = false;
  addonsOffered = [];
  recommendationRecord = null;
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.history.replaceState({}, "", "/en-sg/mp-config");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string) => {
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
      if (url.startsWith("/api/results/addons")) return answered({ addons: addonsOffered });
      if (url === "/api/shop/customize") return answered({ ...RECOMMENDATION, recommendation_record: recommendationRecord });
      if (url === "/api/mp-config/assist?templateId=21") {
        return answered({ placements: [{ section: "left", sub_section: "front", slot: 0, item_id: 901 }] });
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
const restoreToPreview = (country: string, picked: Record<string, unknown> = {}, responseId = KEPT_RESULT) => {
  window.localStorage.setItem("mp_config_response_id", responseId);
  window.localStorage.setItem(
    holdCancelDraftKey("mp-full"),
    JSON.stringify({
      v: 1,
      surface: "mp-full",
      step: "preview",
      responseId,
      measurementUnit: "cm",
      measurementData: MEASURED,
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
        ...picked,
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

describe("MpConfigClient preview shipping", () => {
  it("lists the methods for the country picked last when an earlier country's answer lands after it", async () => {
    restoreToPreview("SG");
    holdShipping = true;
    await mount(<MpConfigClient info={INFO} discoverySourceOptions={[]} />);
    await until(() => host.querySelector("#hold-country"));
    await until(() => held.filter((h) => h.url.endsWith("country=SG")).length === 2);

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
    await mount(<MpConfigClient info={INFO} discoverySourceOptions={[]} />);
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
    await mount(<MpConfigClient info={INFO} discoverySourceOptions={[]} />);
    await until(() => held.filter((h) => h.url.endsWith("country=SG")).length === 2);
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
    await mount(<MpConfigClient info={INFO} discoverySourceOptions={[]} />);
    await until(() => shippingNames().length > 0);
    expect(shippingNames()).toEqual(["Malaysia post"]);
  });
});

describe("MpConfigClient staff assist mix", () => {
  it("seeds the engine's suggested Filling Template once under Strict Mode", async () => {
    panelRenders.length = 0;
    recommendationRecord = { flow: "premium-mpillow", size: "M", templateId: "21", flowRoute: null };
    restoreToPreview("SG");
    await mount(
      <StrictMode>
        <MpConfigClient info={INFO} discoverySourceOptions={[]} staffAssist />
      </StrictMode>,
    );
    await until(() => host.querySelector('[data-assist-template="21"]'));

    expect(panelRenders.at(-1)).toEqual({ template: 21, items: [901] });
    const templateReads = (fetch as unknown as { mock: { calls: string[][] } }).mock.calls.filter(([url]) =>
      String(url).startsWith("/api/mp-config/assist?templateId="),
    );
    expect(templateReads).toHaveLength(1);
  });
});

describe("MpConfigClient Staff assist asks which filling a Neck support is made of", () => {
  const SIX_PLUS_S = 60;
  const SIX_S = 67;
  const NECK = 62;
  const items = [
    { id: SIX_PLUS_S, name: "6D+", subtype: null, size: "S", category: "filling" },
    { id: SIX_S, name: "6D", subtype: null, size: "S", category: "filling" },
    { id: NECK, name: "Cervical Neck Support", subtype: null, size: "M", category: "accessories" },
  ];
  const recipe = (made_of_item_id: number | null) => ({
    placements: [{ section: "center", sub_section: "middle", slot: 1, item_id: NECK, made_of_item_id }],
  });
  const props = () => panel.props as PanelProps;
  const answers = () => host.querySelector("[data-neck-filling-answers]");
  const reason = () => host.querySelector("[data-neck-filling-reason]")?.textContent ?? null;
  const mixButton = (text: string) => [...answers()!.querySelectorAll("button")].find((b) => b.textContent?.trim() === text);
  const cta = () => byLabel("Pay in-store") as HTMLButtonElement;
  const mixSent = () => props().placements.map((p) => [p.itemId, p.madeOfItemId ?? null, p.suggestedMadeOfItemId ?? null]);
  let templates: Record<string, ReturnType<typeof recipe>>;

  beforeEach(() => {
    templates = { "21": recipe(SIX_PLUS_S), "22": recipe(null), "23": recipe(SIX_S) };
    recommendationRecord = { flow: "premium-mpillow", size: "M", templateId: "21", flowRoute: null };
    const earlier = fetch as unknown as (input: string, init?: RequestInit) => Promise<unknown>;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string, init?: RequestInit) => {
        const template = /^\/api\/mp-config\/assist\?templateId=(\d+)$/.exec(String(input))?.[1];
        if (template) return answered(templates[template]);
        if (String(input).startsWith("/api/mp-config/assist/context")) {
          return answered({ ...RECOMMENDATION, default_template: { id: 31, name: "L default", placements: recipe(SIX_S).placements, lines: [] } });
        }
        return earlier(input, init);
      }),
    );
  });

  const open = async () => {
    restoreToPreview("SG", { selectedCover: 3, selectedCase: 4 });
    await mount(
      <MpConfigClient
        info={INFO}
        discoverySourceOptions={[]}
        staffAssist
        canViewResults
        canTakePayment
        studios={[{ id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", name: "Mpillow Studio", address: "1 Studio Rd" }]}
      />,
    );
    await until(() => host.querySelector('[data-assist-template="21"]'));
    await act(async () => props().onItemsChange!(items));
    await until(() => answers());
  };

  it("the suggested template offers its filling, answers nothing, and holds the pay buttons until Staff pick", async () => {
    await open();
    expect(mixSent()).toEqual([[NECK, null, SIX_PLUS_S]]);
    expect(answers()!.textContent).toContain("6D+ S suggested");
    expect(reason()).toBe("Choose the filling of Neck M (center middle) to save.");
    expect(cta().disabled).toBe(true);

    await click(mixButton("Use 6D+ S")!);
    expect(mixSent()).toEqual([[NECK, SIX_PLUS_S, SIX_PLUS_S]]);
    expect(answers()).toBeNull();
    expect(reason()).toBeNull();
    expect(cta().disabled).toBe(false);
  });

  it("the Template tool asks again, and offers only Choose filling for a recipe with none", async () => {
    await open();
    await click(mixButton("Use 6D+ S")!);
    const { fetchPillowTemplate } = await import("@/components/configurator/staff-assist-panel");
    const load = async (id: number) => {
      const loaded = await fetchPillowTemplate(id);
      await act(async () => {
        props().onLoadTemplate(loaded);
        props().onPlacementsChange(loaded.placements);
      });
    };
    await load(23);
    expect(mixSent()).toEqual([[NECK, null, SIX_S]]);
    expect(mixButton("Use 6D S")).toBeDefined();
    await load(22);
    expect(mixSent()).toEqual([[NECK, null, null]]);
    expect([...answers()!.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Choose filling"]);
    expect(cta().disabled).toBe(true);
  });

  it("a size change loads the new size's recipe unanswered, and a tier change keeps the answer", async () => {
    await open();
    await click(mixButton("Use 6D+ S")!);
    await act(async () => props().onApplySizeTier({ size: "M", tier: "premium" }, { size: "M", tier: "basic" }));
    expect(mixSent()).toEqual([[NECK, SIX_PLUS_S, SIX_PLUS_S]]);
    await act(async () => props().onApplySizeTier({ size: "L", tier: "premium" }, { size: "M", tier: "premium" }));
    await settle();
    expect(mixSent()).toEqual([[NECK, null, SIX_S]]);
    await act(async () => props().onItemsChange!(items));
    expect(cta().disabled).toBe(true);
  });

  it("a shopper is asked nothing", async () => {
    restoreToPreview("SG", { selectedCover: 3, selectedCase: 4 });
    await mount(<MpConfigClient info={INFO} discoverySourceOptions={[]} />);
    await until(() => shippingNames().length > 0);
    expect(answers()).toBeNull();
    expect(reason()).toBeNull();
  });
});

describe("MpConfigClient field errors", () => {
  const RESUME = {
    id: "00000000-0000-4000-8000-000000000001",
    token: "draft-token",
    answers: ANSWERS,
    email: "mei@example.com",
    configurator: "full" as const,
  };
  const measureInput = () => host.querySelector<HTMLInputElement>('input[placeholder="Enter measurement"]');
  const measureError = () =>
    [...host.querySelectorAll("p.text-destructive")].find((p) => p.textContent === "Enter a valid measurement") ?? null;
  const afterTransition = () => settle(350);
  const toShoulderStep = async () => {
    await mount(<MpConfigClient info={INFO} discoverySourceOptions={[]} resumeDraft={RESUME} />);
    await until(() => measureInput());
  };

  it("shows the measurement error on Continue and drops it once the measurement is valid", async () => {
    await toShoulderStep();
    typeField(measureInput()!, "0");
    await click(byLabel("Continue")!);
    expect(measureError()).not.toBeNull();

    typeField(measureInput()!, "15");
    await settle();
    expect(measureError()).toBeNull();
  });

  it("keeps a dropped error hidden when the answer turns invalid again, until the next Continue", async () => {
    await toShoulderStep();
    typeField(measureInput()!, "0");
    await click(byLabel("Continue")!);
    typeField(measureInput()!, "15");
    typeField(measureInput()!, "0");
    await settle();
    expect(measureError()).toBeNull();

    await click(byLabel("Continue")!);
    expect(measureError()).not.toBeNull();
  });

  it("clears the step's errors when the visitor leaves the step and comes back", async () => {
    const emailError = () =>
      [...host.querySelectorAll("p.text-destructive")].find((p) => p.textContent === "Enter a valid email address") ?? null;
    await mount(<MpConfigClient info={INFO} discoverySourceOptions={[]} askEmailFirst />);
    await click(byLabel("Get Started")!);
    await afterTransition();
    await click(byLabel("Continue")!);
    await afterTransition();
    typeField(host.querySelector<HTMLInputElement>("#mp-name")!, "Mei");
    typeField(host.querySelector<HTMLInputElement>("#mp-email")!, "mei");
    await click(byLabel("Continue")!);
    expect(emailError()).not.toBeNull();

    await click(byLabel("Back")!);
    await afterTransition();
    expect(host.querySelector("#mp-email")).toBeNull();
    await click(byLabel("Continue")!);
    await afterTransition();
    expect(host.querySelector<HTMLInputElement>("#mp-email")!.value).toBe("mei");
    expect(emailError()).toBeNull();
  });
});

describe("MpConfigClient Proceed with missing details", () => {
  const holdRequests = () =>
    (fetch as unknown as { mock: { calls: string[][] } }).mock.calls.filter(([url]) => String(url) === "/api/results/hold");
  const proceed = async () => {
    const button = await until(() => (byLabel("Proceed") ?? byLabel("Pre-order")) as HTMLButtonElement | null);
    expect(button.disabled).toBe(false);
    await click(button);
    await settle(50);
  };

  it("takes the visitor to the cover and case choice first when it is missing, and does not hold", async () => {
    restoreToPreview("SG");
    await mount(<MpConfigClient info={INFO} discoverySourceOptions={[]} />);
    await until(() => shippingNames().length > 0);

    await proceed();

    const focused = document.activeElement as HTMLElement;
    expect(focused.getAttribute("data-field-error-key")).toBe("cover case");
    const message = document.getElementById(focused.getAttribute("aria-describedby") ?? "");
    expect(message?.textContent).toContain("Choose a cover");
    expect(holdRequests()).toHaveLength(0);
  });

  it("focuses the first missing contact field below the finish, flagged and described by its message", async () => {
    restoreToPreview("SG", { selectedCover: 3, selectedCase: 4, holdEmail: "mei@example.com" });
    await mount(<MpConfigClient info={INFO} discoverySourceOptions={[]} />);
    await until(() => shippingNames().length > 0);

    await proceed();

    const focused = document.activeElement as HTMLElement;
    expect(focused.id).toBe("hold-phone");
    expect(focused.getAttribute("aria-invalid")).toBe("true");
    const message = document.getElementById(focused.getAttribute("aria-describedby") ?? "");
    expect(message?.textContent).toBe("Enter a valid mobile number");
    expect(message?.classList.contains("text-destructive")).toBe(true);
    expect(holdRequests()).toHaveLength(0);
  });
});

describe("MpConfigClient review step: Staff pay at the counter, guests and partners take the hold", () => {
  const STUDIO = { id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", name: "Mpillow Studio", address: "1 Studio Rd" };
  const PARTNER = { code: "CLINIC1", name: "Clinic", logoUrl: null, description: null };
  const filled = {
    selectedCover: 3,
    selectedCase: 4,
    holdEmail: "ada@example.com",
    holdPhone: "+65 9123 4567",
    discoverySource: "instagram",
    holdAddress: { recipient: "Ada", line1: "1 Road", line2: "", city: "Singapore", postal_code: "123456", country: "SG" },
  };
  const posted = (path: string) =>
    (fetch as unknown as { mock: { calls: [string, RequestInit?][] } }).mock.calls
      .filter(([url]) => String(url) === path)
      .map(([, init]) => JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>);
  let orderRow: Record<string, unknown>;

  beforeEach(() => {
    recommendationRecord = { flow: "premium-mpillow", size: "M", templateId: "21", flowRoute: null };
    orderRow = { status: "pending", paid_at: null, hand_over_on_payment: true, shipping_address: { collect_location: { id: STUDIO.id, name: STUDIO.name } } };
    const earlier = fetch as unknown as (input: string, init?: RequestInit) => Promise<unknown>;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string, init?: RequestInit) => {
        const url = String(input);
        if (url === "/api/staff-orders/from-result") {
          return answered({
            ok: true,
            resultId: "r-1",
            order: { id: "o-1", order_number: "MP-1001", total: 436 },
            fulfilment: "self_collect",
            handOverOnPayment: true,
            link: { url: "https://mpillow.test/pay/t-1", expires_at: "2026-12-23T00:00:00Z" },
            emailed: { ok: true, sentTo: "ada@example.com" },
          });
        }
        if (url === "/api/shop/orders/o-1") return answered({ ok: true, row: { id: "o-1", ...orderRow } });
        if (url === "/api/results/hold") {
          return answered({ ok: true, resultId: "r-1", accessToken: "tok", checkoutUrl: "#held", authorizedAmount: 436, currency: "SGD" });
        }
        return earlier(input, init);
      }),
    );
  });

  const toReview = async (props: Record<string, unknown>) => {
    restoreToPreview("SG", filled);
    await mount(<MpConfigClient info={INFO} discoverySourceOptions={[]} {...props} />);
    await until(() => byLabel("Pay") ?? byLabel("Pre-order"));
    await settle(50);
  };
  const press = async (label: string) => {
    const button = await until(() => {
      const b = byLabel(label) as HTMLButtonElement | null;
      return b && !b.disabled ? b : null;
    });
    await click(button);
    await settle(50);
  };
  const totalShown = () => {
    const label = [...host.querySelectorAll("span")].find((s) => /^(Total \(before tax\)|Ballpark)/.test(s.textContent ?? ""));
    return Number((label?.nextElementSibling?.textContent ?? "").replace(/[^0-9.]/g, ""));
  };

  it("Staff: the button is Pay, Self-collect is preselected with no address form, and Pay makes the Order, never a hold", async () => {
    await toReview({ staffAssist: true, canViewResults: true, canTakePayment: true, studios: [STUDIO] });
    expect(byLabel("Pre-order")).toBeNull();
    expect(byLabel("Send to customer’s phone")).toBeNull();
    expect(host.querySelector('[data-fulfilment="self_collect"]')?.getAttribute("aria-checked")).toBe("true");
    expect(host.querySelector("#hold-country")).toBeNull();
    await until(() => host.querySelector('[data-assist-template="21"]'));

    await press("Pay");

    expect(posted("/api/results/hold")).toHaveLength(0);
    const [body] = posted("/api/staff-orders/from-result");
    expect(body).toMatchObject({ pay: "link", fulfilment: "self_collect", collectLocationId: STUDIO.id, email: "ada@example.com" });
    expect(body).not.toHaveProperty("shippingAddress");
    expect(body).not.toHaveProperty("shippingMethodId");
    expect(body).not.toHaveProperty("handover");
    expect(body.assistFilling).toMatchObject({ placements: [{ item_id: 901 }], templateId: 21 });
    await until(() => document.querySelector('svg[aria-label="Payment link QR code"]'));
  });

  it("Staff: the dialog turns to Paid from the Order, not from the create call", async () => {
    await toReview({ staffAssist: true, canViewResults: true, canTakePayment: true, studios: [STUDIO] });
    await until(() => host.querySelector('[data-assist-template="21"]'));
    await press("Pay");
    const dialog = () => document.querySelector('[role="dialog"]')?.textContent ?? "";
    await until(() => dialog().includes("Waiting for payment"));
    expect(dialog()).not.toContain("Paid.");

    orderRow = { ...orderRow, status: "delivered", paid_at: "2026-12-16T10:00:00Z" };
    await until(() => dialog().includes("Paid. Hand over the pillow."), 400);
  });

  it("Staff: Ship shows the address form, adds shipping to the total and sends the address", async () => {
    await toReview({ staffAssist: true, canViewResults: true, canTakePayment: true, studios: [STUDIO] });
    const collected = totalShown();
    await click(host.querySelector<HTMLElement>('[data-fulfilment="ship"]')!);
    await until(() => shippingNames().length > 0);
    expect(totalShown()).toBe(collected + 10);
    await until(() => host.querySelector('[data-assist-template="21"]'));

    await press("Pay");

    const [body] = posted("/api/staff-orders/from-result");
    expect(body).toMatchObject({ fulfilment: "ship", shippingMethodId: "sg-courier", shippingAddress: { line1: "1 Road" } });
    expect(body).not.toHaveProperty("collectLocationId");
  });

  describe("Pay in-store", () => {
    const staff = { staffAssist: true, canViewResults: true, canTakePayment: true, studios: [STUDIO] };
    const pressBoth = async (first: string, second: string) => {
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
    };

    it("sits beside Pay and makes the Order with pay in_store and the same fulfilment, with no QR dialog", async () => {
      await toReview(staff);
      expect(byLabel("Pay in-store")).not.toBeNull();
      await until(() => host.querySelector('[data-assist-template="21"]'));

      await press("Pay in-store");

      expect(posted("/api/results/hold")).toHaveLength(0);
      const sent = posted("/api/staff-orders/from-result");
      expect(sent).toHaveLength(1);
      expect(sent[0]).toMatchObject({ pay: "in_store", fulfilment: "self_collect", collectLocationId: STUDIO.id });
      expect(sent[0]).not.toHaveProperty("shippingAddress");
      expect(document.querySelector('svg[aria-label="Payment link QR code"]')).toBeNull();
      expect(window.localStorage.getItem("mp_config_response_id")).toBeNull();
      expect(window.localStorage.getItem(holdCancelDraftKey("mp-full"))).toBeNull();
      expect((byLabel("Pay") as HTMLButtonElement).disabled).toBe(true);
    });

    it("Ship applies to Pay in-store too", async () => {
      await toReview(staff);
      await click(host.querySelector<HTMLElement>('[data-fulfilment="ship"]')!);
      await until(() => shippingNames().length > 0);
      await until(() => host.querySelector('[data-assist-template="21"]'));
      await press("Pay in-store");
      const [body] = posted("/api/staff-orders/from-result");
      expect(body).toMatchObject({ pay: "in_store", fulfilment: "ship", shippingMethodId: "sg-courier" });
    });

    it.each([
      ["a double press of Pay in-store", "Pay in-store", "Pay in-store"],
      ["Pay then Pay in-store", "Pay", "Pay in-store"],
      ["Pay in-store then Pay", "Pay in-store", "Pay"],
    ])("%s sends one request: the review step is closed once either is pressed", async (_name, first, second) => {
      await toReview(staff);
      await until(() => host.querySelector('[data-assist-template="21"]'));
      await pressBoth(first, second);
      const sent = posted("/api/staff-orders/from-result");
      expect(sent).toHaveLength(1);
      expect(sent[0].pay).toBe(first === "Pay" ? "link" : "in_store");
    });
  });

  describe("a discount on an add-on line", () => {
    const staff = { staffAssist: true, canViewResults: true, canTakePayment: true, studios: [STUDIO] };
    const SPARE = "Spare satin";
    const spareRow = () => host.querySelector<HTMLElement>('[data-addon-row="41"]')!;
    const lineDiscounts = () => {
      const label = [...host.querySelectorAll("span")].find((s) => s.textContent === "Line discounts");
      return label?.nextElementSibling?.textContent ?? null;
    };
    const more = () => click(byLabel(`One more ${SPARE}`)!);
    const give = async (kind: "Dollars off" | "Percent off", value: string) => {
      await choose(byLabel(`More for ${SPARE}`)!, /discount…/);
      await click(byLabel(kind)!);
      await typeField(host.querySelector<HTMLInputElement>("#addon-discount-41")!, value);
      await click(byLabel("Apply")!);
    };
    beforeEach(() => {
      addonsOffered = [{ item_id: 41, name: SPARE, msrp: 50, currency: "SGD", group: "Spare covers" }];
    });

    it("Staff: comes off the total, shows as Line discounts, and is sent on the line", async () => {
      await toReview(staff);
      const before = totalShown();
      await more();
      await more();
      await give("Dollars off", "15");
      expect(totalShown()).toBe(before + 85);
      expect(lineDiscounts()).toBe("− SGD 15.00");
      await until(() => host.querySelector('[data-assist-template="21"]'));
      await press("Pay in-store");
      expect(posted("/api/staff-orders/from-result")[0].addonLines).toEqual([
        { item_id: 41, quantity: 2, discount: { kind: "amount", value: 15 } },
      ]);
    });

    it("Staff: an amount more than its line cannot be paid until it is changed", async () => {
      await toReview(staff);
      await more();
      await more();
      await give("Dollars off", "60");
      await click(byLabel(`One fewer ${SPARE}`)!);
      expect((byLabel("Pay") as HTMLButtonElement).disabled).toBe(true);
      expect((byLabel("Pay in-store") as HTMLButtonElement).disabled).toBe(true);
      await give("Percent off", "100");
      expect((byLabel("Pay") as HTMLButtonElement).disabled).toBe(false);
    });

    it("Staff: an item taken off and added again is back at list price", async () => {
      await toReview(staff);
      await more();
      await give("Percent off", "100");
      expect(spareRow().textContent).toContain("Free");
      await click(byLabel(`One fewer ${SPARE}`)!);
      await more();
      expect(spareRow().querySelector("s")).toBeNull();
      expect(lineDiscounts()).toBeNull();
    });

    it("Staff: is still there after a reload", async () => {
      await toReview(staff);
      await more();
      await give("Percent off", "20");
      const total = totalShown();
      act(() => root?.unmount());
      host.remove();
      await mount(<MpConfigClient info={INFO} discoverySourceOptions={[]} {...staff} />);
      await until(() => host.querySelector('[data-addon-row="41"] s'));
      expect(spareRow().textContent).toContain("SGD 40.00");
      expect(totalShown()).toBe(total);
    });

    it("Staff: a Result opened to edit shows the discount it holds and saves it back", async () => {
      await mount(
        <MpConfigClient
          info={INFO}
          discoverySourceOptions={[]}
          {...staff}
          staffEdit={{
            id: KEPT_RESULT,
            status: "assigned",
            size: "M",
            tier: "premium",
            measurements: MEASURED,
            email: "mei@example.com",
            phone: "+6591234567",
            discoverySource: "",
            discoverySourceOther: "",
            preferences: [{ item_id: 3, category: "cover" }, { item_id: 4, category: "case" }],
            addonItemIds: [41],
            addonQuantities: { 41: 2 },
            addonDiscounts: { 41: { kind: "amount", value: 15 } },
            shippingMethodSlug: null,
            shippingAddress: null,
            placements: [],
            fillingTemplateId: null,
            items: [],
            currency: "SGD",
            authorizedAmount: null,
            finalAmount: null,
            coupon: null,
          }}
        />,
      );
      await until(() => host.querySelector('[data-addon-row="41"] s'));
      expect(spareRow().textContent).toContain("SGD 85.00");
      expect(lineDiscounts()).toBe("− SGD 15.00");
      await press("Save configuration");
      expect(posted(`/api/results/${KEPT_RESULT}/reconfigure`)[0].addonLines).toEqual([
        { item_id: 41, quantity: 2, discount: { kind: "amount", value: 15 } },
      ]);
    });

    it("a customer has no menu, and one left on the device is neither shown nor sent", async () => {
      restoreToPreview("SG", { ...filled, selectedAddons: [41], addonDiscounts: { 41: { kind: "percent", value: 100 } } });
      await mount(<MpConfigClient info={INFO} discoverySourceOptions={[]} />);
      await until(() => byLabel(`One fewer ${SPARE}`));
      expect(byLabel(`More for ${SPARE}`)).toBeNull();
      expect(lineDiscounts()).toBeNull();
      await press("Pre-order");
      expect(posted("/api/results/hold")[0].addonLines).toEqual([{ item_id: 41, quantity: 1 }]);
    });
  });

  it("a refused Pay after the Result was submitted stops saving the draft over it, so a second press writes nothing", async () => {
    const earlier = fetch as unknown as (input: string, init?: RequestInit) => Promise<unknown>;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string, init?: RequestInit) => {
        const url = String(input);
        if (url === "/api/mp-config/responses" && init?.method === "POST") {
          return { ok: false, status: 500, json: async () => ({ error: "down" }) };
        }
        if (url === "/api/staff-orders/from-result") {
          return { ok: false, status: 409, json: async () => ({ error: "Another press won", resultId: "r-1" }) };
        }
        return earlier(input, init);
      }),
    );
    await toReview({ staffAssist: true, canViewResults: true, canTakePayment: true, studios: [STUDIO] });
    await until(() => host.querySelector('[data-assist-template="21"]'));

    await press("Pay");
    expect(posted("/api/staff-orders/from-result")).toHaveLength(1);
    const savesAfterRefusal = posted("/api/mp-config/responses").length;

    await press("Pay");
    expect(posted("/api/staff-orders/from-result")).toHaveLength(2);
    expect(posted("/api/mp-config/responses")).toHaveLength(savesAfterRefusal);
  });

  it.each([
    ["a guest", {}],
    ["a partner", { partner: PARTNER }],
    ["Staff who can see Results but not take payment (no orders permission)", { staffAssist: true, canViewResults: true, canTakePayment: false, studios: [] }],
  ])("%s keeps the card hold: Pre-order (the sample build is short), a shipping choice, and no Order", async (_who, props) => {
    await toReview(props);
    expect(byLabel("Pay")).toBeNull();
    expect(byLabel("Pay in-store")).toBeNull();
    expect(host.querySelector("[data-fulfilment]")).toBeNull();
    await until(() => shippingNames().length > 0);

    await press("Pre-order");

    expect(posted("/api/staff-orders/from-result")).toHaveLength(0);
    const [body] = posted("/api/results/hold");
    expect(body).toMatchObject({ shippingMethodId: "sg-courier" });
    expect(body).not.toHaveProperty("pay");
  });

  describe("a reload while the previous customer's Order waits for payment", () => {
    const R1 = "11111111-1111-4111-8111-111111111111";
    const SESSION_KEY = "mp_config_response_id";
    const waitingOn = () => {
      window.localStorage.setItem(SESSION_KEY, R1);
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
    const staff = { staffAssist: true, canViewResults: true, canTakePayment: true, studios: [STUDIO] };
    const panel = () => document.querySelector("[data-waiting-order]");
    const autosavesTo = (id: string) => posted("/api/mp-config/responses").filter((b) => b.id === id);

    it("shows the waiting Order instead of an editable review step, and saves nothing to it", async () => {
      waitingOn();
      restoreToPreview("SG", filled, R1);
      await mount(<MpConfigClient info={INFO} discoverySourceOptions={[]} {...staff} />);
      await until(() => panel());
      expect(panel()?.textContent).toContain("An order is waiting for payment");
      expect(panel()?.querySelector("a")?.getAttribute("href")).toBe("/en-sg/settings/orders/o-1");
      expect(document.body.style.pointerEvents).toBe("none");
      await settle(100);
      expect(autosavesTo(R1)).toHaveLength(0);
    });

    it("Start a new customisation forgets the waiting Result and its draft, so the next Pay is a new Result", async () => {
      waitingOn();
      restoreToPreview("SG", filled, R1);
      await mount(<MpConfigClient info={INFO} discoverySourceOptions={[]} {...staff} />);
      const startNew = await until(() =>
        [...(panel()?.querySelectorAll("button") ?? [])].find((b) => b.textContent === "Start a new customisation") ?? null,
      );
      await click(startNew);
      expect(window.localStorage.getItem(SESSION_KEY)).toBeNull();
      expect(window.localStorage.getItem(holdCancelDraftKey("mp-full"))).toBeNull();

      act(() => root?.unmount());
      host.remove();
      await mount(<MpConfigClient info={INFO} discoverySourceOptions={[]} {...staff} />);
      const fresh = window.localStorage.getItem(SESSION_KEY);
      expect(fresh).toMatch(/^[0-9a-f-]{36}$/);
      expect(fresh).not.toBe(R1);
      expect(panel()).toBeNull();

      act(() => root?.unmount());
      host.remove();
      restoreToPreview("SG", { ...filled, holdEmail: "bea@example.com" }, fresh!);
      await mount(<MpConfigClient info={INFO} discoverySourceOptions={[]} {...staff} />);
      await until(() => byLabel("Pay"));
      await until(() => host.querySelector('[data-assist-template="21"]'));
      await press("Pay");

      const [body] = posted("/api/staff-orders/from-result");
      expect(body.email).toBe("bea@example.com");
      expect(body.responseId).toBe(fresh);
    });
  });

  describe("the next customer on the same device", () => {
    const A = "22222222-2222-4222-8222-222222222222";
    const SESSION_KEY = "mp_config_response_id";
    const staff = { staffAssist: true, canViewResults: true, canTakePayment: true, studios: [STUDIO] };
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

    it("starts at Welcome with nothing of the previous customer once their Result was submitted", async () => {
      restoreToPreview("SG", filled, A);
      window.sessionStorage.setItem("mp_paired_build_handoff", JSON.stringify({ v: 2, anchorId: A, companionId: "c", bolster: { heightCm: "170" } }));
      answerCheck(() => answered({ response: { id: A, is_final: true, awaiting_card: false, awaiting_payment: false } }));
      await mount(<MpConfigClient info={INFO} discoverySourceOptions={[]} {...staff} />);
      await until(() => (window.localStorage.getItem(SESSION_KEY) !== A ? true : null));
      await settle(50);
      expect(step()).toBe("welcome");
      expect(showsPrevious()).toBe(false);
      expect(window.localStorage.getItem(holdCancelDraftKey("mp-full"))).toBeNull();
      expect(window.sessionStorage.getItem("mp_paired_build_handoff")).toBeNull();
    });

    it("a mount check that fails starts a new Result instead of keeping the stored one", async () => {
      restoreToPreview("SG", filled, A);
      answerCheck(() => ({ ok: false, status: 500, json: async () => ({ error: "down" }) }));
      await mount(<MpConfigClient info={INFO} discoverySourceOptions={[]} {...staff} />);
      const fresh = await until(() => {
        const id = window.localStorage.getItem(SESSION_KEY);
        return id && id !== A ? id : null;
      });
      expect(fresh).toMatch(/^[0-9a-f-]{36}$/);
      await settle(50);
      expect(step()).toBe("welcome");
      expect(window.localStorage.getItem(holdCancelDraftKey("mp-full"))).toBeNull();
    });

    it("a mount check that fails once is tried again, and keeps the Result and its review step", async () => {
      restoreToPreview("SG", filled, A);
      let calls = 0;
      answerCheck(() =>
        ++calls === 1 ? Promise.reject(new TypeError("Failed to fetch")) : answered({ response: { id: A, is_final: false } }),
      );
      await mount(<MpConfigClient info={INFO} discoverySourceOptions={[]} {...staff} />);
      await until(() => byLabel("Pay"), 100);
      expect(calls).toBeGreaterThanOrEqual(2);
      expect(window.localStorage.getItem(SESSION_KEY)).toBe(A);
      expect(showsPrevious()).toBe(true);
    });

    it("back from a cancelled hold with the check down keeps the stored Result, so it is not orphaned", async () => {
      window.history.replaceState({}, "", "/en-sg/mp-config?hold_cancelled=1&partner=CLINIC1");
      restoreToPreview("SG", filled, A);
      answerCheck(() => ({ ok: false, status: 503, json: async () => ({ error: "down" }) }));
      await mount(<MpConfigClient info={INFO} discoverySourceOptions={[]} />);
      await until(() => byLabel("Pre-order"), 100);
      expect(window.localStorage.getItem(SESSION_KEY)).toBe(A);
      expect(showsPrevious()).toBe(true);
    });

    it("the first email is not taken as saved while the device's Result is still being checked", async () => {
      window.localStorage.setItem(SESSION_KEY, A);
      answerCheck(() => new Promise(() => undefined));
      await mount(<MpConfigClient info={INFO} discoverySourceOptions={[]} askEmailFirst />);
      await click(byLabel("Get Started")!);
      await settle(400);
      await click(byLabel("Continue")!);
      await settle(400);
      typeField(await until(() => host.querySelector<HTMLInputElement>("#mp-name")), "Mei");
      typeField(host.querySelector<HTMLInputElement>("#mp-email")!, "mei@example.com");
      await settle();
      await click(byLabel("Continue")!);
      await settle(350);
      expect(step()).toBe("name");
      expect(posted("/api/mp-config/responses").filter((b) => b.draftEmail)).toHaveLength(0);
    });

    it("still restores the review step after a reload while the Result is a draft", async () => {
      restoreToPreview("SG", filled, A);
      answerCheck(() => answered({ response: { id: A, is_final: false } }));
      await mount(<MpConfigClient info={INFO} discoverySourceOptions={[]} {...staff} />);
      await until(() => byLabel("Pay"));
      expect(window.localStorage.getItem(SESSION_KEY)).toBe(A);
      expect(showsPrevious()).toBe(true);
    });
  });
});
