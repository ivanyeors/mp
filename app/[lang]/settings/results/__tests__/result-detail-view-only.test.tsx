// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import "@/components/block-editor/__tests__/dom";

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "r1" }),
  usePathname: () => "/en-sg/settings/results/r1",
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
}));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("@/components/ui/select", () => ({
  Select: ({ value, onValueChange, children }: { value: string; onValueChange: (v: string) => void; children: ReactNode }) => (
    <select value={value} onChange={(e) => onValueChange(e.target.value)}>
      <option value="" />
      {children}
    </select>
  ),
  SelectTrigger: () => null,
  SelectValue: () => null,
  SelectContent: ({ children }: { children: ReactNode }) => <>{children}</>,
  SelectItem: ({ value, children }: { value: string; children: ReactNode }) => <option value={value}>{children}</option>,
}));
vi.mock("@/components/spatial/use-pillow-fit", () => ({
  usePillowFit: () => ({}),
  useBolsterFit: () => ({}),
  useItemMaps: () => ({ itemSubtypes: new Map(), itemSizes: new Map(), itemDims: new Map() }),
  useCut: () => ({ setCut: () => {}, onDiveChange: () => {} }),
}));
vi.mock("../[id]/filling-mix-workbench", () => ({
  FillingMixWorkbench: ({ notice, picker, actions }: { notice?: ReactNode; picker?: ReactNode; actions?: ReactNode }) => (
    <div>
      {notice}
      {picker}
      {actions}
    </div>
  ),
  WorkbenchTile: ({ title, aside }: { title: string; aside?: ReactNode }) => <section aria-label={title}>{aside}</section>,
}));

const { default: ResultDetailPage } = await import("../[id]/result-detail-client");

let requests: { url: string; method: string }[] = [];
beforeEach(() => {
  requests = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init?: RequestInit) => {
      requests.push({ url: String(url), method: init?.method ?? "GET" });
      return new Promise(() => {});
    }),
  );
});

let root: Root | null = null;
let host: HTMLElement;
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host?.remove();
  vi.unstubAllGlobals();
});

const mount = async (canEdit: boolean, response: Record<string, unknown>) => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <ResultDetailPage
        initialData={
          {
            detail: {
              response: {
                id: "r1",
                source: "manual",
                product_type: "pillow",
                suggested_size: "M",
                suggested_tier: "basic",
                assigned_size: null,
                assigned_tier: null,
                suggested_length: null,
                assigned_length: null,
                filling_template_id: null,
                filling_fingerprint: null,
                recommendation_record: null,
                payment_intent_id: "pi_1",
                authorized_amount: 320,
                order_id: null,
                customer_email: "c1@example.com",
                data: { name: "Walk in", shoulderLength: "45" },
                created_at: "2026-12-16T02:00:00Z",
                updated_at: "2026-12-16T02:00:00Z",
                ...response,
              },
              order_number: null,
              order: null,
              suggestion: null,
            },
            assignPrep: null,
            fillingItems: [],
            canEdit,
            fillingMix: null,
            staff: [{ id: "00000000-0000-4000-8000-00000000a001", name: "Wei", memberId: "m1" }],
          } as never
        }
      />,
    ),
  );
};

const buttons = () => [...host.querySelectorAll("button")].map((b) => b.textContent?.trim());
const WRITES = [
  "Save",
  "Cancel result",
  "Edit configuration",
  "Save assignment",
  "Request payment",
  "Delete",
  "Delete result",
  "Finish customisation…",
  "Show link and QR code",
];
const writesSent = () => requests.filter((r) => r.method !== "GET" || r.url.includes("/card-request"));

describe("Result detail for a role with Results and not Results Edit", () => {
  it.each([
    ["a To do Result", { status: "held" }],
    ["a Waiting on customer Result", { status: "assigned", assigned_size: "M", assigned_tier: "basic", final_amount: 320 }],
    ["a Draft", { status: null, payment_intent_id: null }],
    ["an Awaiting card Result", { status: "held", payment_intent_id: null, authorized_amount: null }],
  ])("shows %s with no control that writes", async (_what, response) => {
    await mount(false, response);
    expect(host.textContent).toContain("Result details");
    const shown = buttons();
    for (const write of WRITES) expect(shown).not.toContain(write);
    expect(host.textContent).not.toContain("Reprices this result");
    expect(writesSent()).toEqual([]);
  });

  it("shows the measurements and the assignment fields, disabled", async () => {
    await mount(false, { status: "held" });
    const measurements = [...host.querySelectorAll("fieldset")].find((f) => f.textContent?.includes("Shoulder length"))!;
    const inputs = [...measurements.querySelectorAll("input, select")];
    expect(inputs.length).toBeGreaterThan(5);
    expect(inputs.every((i) => i.matches(":disabled"))).toBe(true);
    const assignment = host.querySelector("#assignment fieldset")!;
    expect([...assignment.querySelectorAll("select")].every((i) => i.matches(":disabled"))).toBe(true);
  });

  it("shows an Mbolster's Measured by card disabled", async () => {
    await mount(false, { status: "held", product_type: "bolster", suggested_size: null, suggested_tier: null });
    const card = [...host.querySelectorAll("fieldset")].find((f) => f.textContent?.includes("Measured by"))!;
    expect(card.disabled).toBe(true);
    expect([...card.querySelectorAll("select")].length).toBeGreaterThan(0);
    expect([...card.querySelectorAll("select")].every((i) => i.matches(":disabled"))).toBe(true);
  });

  it("offers the writes to a role with Results Edit", async () => {
    await mount(true, { status: "held" });
    expect(buttons()).toEqual(expect.arrayContaining(["Save", "Cancel result", "Edit configuration", "Save assignment"]));
    const measurements = [...host.querySelectorAll("fieldset")].find((f) => f.textContent?.includes("Shoulder length"))!;
    expect([...measurements.querySelectorAll("input")].some((i) => i.matches(":disabled"))).toBe(false);
  });

  it("offers Request payment, with what it does, to a role with Results Edit", async () => {
    await mount(true, { status: "assigned", assigned_size: "M", assigned_tier: "basic", final_amount: 320 });
    expect(buttons()).toContain("Request payment");
    expect(host.textContent).toContain("Reprices this result");
  });
});
