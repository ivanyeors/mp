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
vi.mock("@/components/ui/select", async () => {
  const { createContext, useContext } = await import("react");
  const Picked = createContext<(v: string) => void>(() => {});
  return {
    Select: ({ value, onValueChange, children }: { value: string; onValueChange: (v: string) => void; children: ReactNode }) => (
      <Picked.Provider value={onValueChange}>
        <div data-select={value}>{children}</div>
      </Picked.Provider>
    ),
    SelectTrigger: ({ id, disabled }: { id?: string; disabled?: boolean }) => <button type="button" id={id} disabled={disabled} />,
    SelectValue: () => null,
    SelectGroupLabel: ({ children }: { children: ReactNode }) => <div>{children}</div>,
    SelectContent: ({ children }: { children: ReactNode }) => <div role="listbox">{children}</div>,
    SelectItem: ({ value, children, disabled }: { value: string; children: ReactNode; disabled?: boolean }) => {
      const pick = useContext(Picked);
      return (
        <button type="button" role="option" aria-selected={false} disabled={disabled} onClick={() => pick(value)}>
          {children}
        </button>
      );
    },
  };
});
vi.mock("@/components/spatial/use-pillow-fit", () => ({
  usePillowFit: () => ({}),
  useBolsterFit: () => ({}),
  useItemMaps: () => ({ itemSubtypes: new Map(), itemSizes: new Map(), itemDims: new Map() }),
  useCut: () => ({ setCut: () => {}, onDiveChange: () => {} }),
}));
vi.mock("../[id]/filling-mix-workbench", () => ({
  FillingMixWorkbench: ({ notice, picker, packList }: { notice?: ReactNode; picker?: ReactNode; packList?: ReactNode }) => (
    <div>
      {notice}
      {picker}
      {packList}
    </div>
  ),
  WorkbenchTile: ({ title, aside }: { title: string; aside?: ReactNode }) => <section aria-label={title}>{aside}</section>,
}));

const { default: ResultDetailPage } = await import("../[id]/result-detail-client");

const WEI = "00000000-0000-4000-8000-00000000a001";
const JESS = "00000000-0000-4000-8000-00000000a002";
const STAFF = [
  { id: WEI, name: "Wei", memberId: "m1" },
  { id: JESS, name: "Jess", memberId: "m1" },
];

const posts: Array<Record<string, unknown>> = [];
beforeEach(() => {
  posts.length = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/mp-config/responses" && init?.method === "POST") posts.push(JSON.parse(String(init.body)));
      return { ok: true, status: 200, json: async () => ({ ok: true }) };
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

const PAID = {
  id: "r1",
  is_final: true,
  status: "captured",
  order_id: "o1",
  source: "manual",
  product_type: "pillow",
  suggested_size: "M",
  suggested_tier: "premium",
  assigned_size: "M",
  assigned_tier: "premium",
  suggested_length: null,
  assigned_length: null,
  filling_template_id: null,
  filling_fingerprint: null,
  recommendation_record: null,
  data: { name: "Hannah" },
  measured_by_type: "staff",
  measured_by_staff_id: WEI,
  created_at: "2026-12-16T02:00:00Z",
  updated_at: "2026-12-16T02:00:00Z",
};

const PAID_ORDER = {
  order_number: "MP-20261216-0005",
  order: { id: "o1", total: 396, currency: "SGD", status: "delivered", paid_at: "2026-12-16T03:00:00Z", delivered_at: null },
};

const mount = async (ownerOrAdmin: boolean, response: Record<string, unknown> = {}, order: Record<string, unknown> = PAID_ORDER) => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <ResultDetailPage
        initialData={
          {
            detail: {
              response: { ...PAID, ...response },
              ...order,
              suggestion: null,
            },
            assignPrep: null,
            fillingItems: [],
            canEdit: true,
            fillingMix: null,
            staff: STAFF,
            ownerOrAdmin,
          } as never
        }
      />,
    ),
  );
};

const picker = () => host.querySelector<HTMLButtonElement>("button#measured-by");
const field = () => picker()!.closest("[data-select]")!.parentElement!;
const options = () => [...field().querySelectorAll<HTMLButtonElement>("[role=option]")].map((o) => o.textContent);
const choose = (name: string) =>
  act(async () => [...field().querySelectorAll<HTMLButtonElement>("[role=option]")].find((o) => o.textContent === name)!.click());

describe("Measured by on a submitted, paid Result", () => {
  it("is open to an Owner or Admin, offering Staff profiles only, and says why in one line", async () => {
    await mount(true);
    expect(picker()?.disabled).toBe(false);
    expect(options()).toEqual(["Wei", "Jess"]);
    expect(field().textContent).toContain(
      "Submitted, so only another Staff profile can be picked: switching to the customer would change the measurement fee.",
    );
    expect(field().textContent).not.toContain("stays as sent");
  });

  it("saves the Owner's pick of another Staff profile", async () => {
    await mount(true);
    expect(picker()?.disabled).toBe(false);
    await choose("Jess");
    expect(posts).toEqual([{ id: "r1", data: {}, measuredBy: { type: "staff", staffId: JESS } }]);
  });

  it("stays locked for anyone else, as sent", async () => {
    await mount(false);
    expect(picker()?.disabled).toBe(true);
    expect(field().textContent).toContain("Sent to the group, so it stays as sent.");
    expect(field().textContent).not.toContain("measurement fee");
  });

  it("stays locked for an Owner or Admin when the customer measured, with the fee as the reason", async () => {
    await mount(true, { measured_by_type: "by_user", measured_by_staff_id: null });
    expect(picker()?.disabled).toBe(true);
    expect(field().textContent).toContain("Measured by the customer, so it stays: switching to Staff would add the measurement fee.");
  });

  it("is the same Mbolster card, open to an Owner or Admin", async () => {
    await mount(true, { product_type: "bolster", suggested_size: null, suggested_tier: null, assigned_size: null, assigned_tier: null });
    expect(picker()?.disabled).toBe(false);
    expect(options()).toEqual(["Wei", "Jess"]);
    expect(field().textContent).toContain("only another Staff profile can be picked");
  });
});

describe("Measured by on a Result not yet sent to the group", () => {
  it.each([
    ["an Owner or Admin", true],
    ["anyone else", false],
  ])("is open to %s with the customer and every Staff profile, and no note", async (_who, ownerOrAdmin) => {
    await mount(ownerOrAdmin, { is_final: false, status: null, order_id: null });
    expect(picker()?.disabled).toBe(false);
    expect(options()).toEqual(["by user", "Wei", "Jess"]);
    expect(field().textContent).not.toMatch(/stays as sent|measurement fee/);
  });
});

describe("Measured by on a Result Staff finished by hand", () => {
  const HAND_FINISHED = { is_final: false, status: "held", order_id: null, final_amount: 436 };
  const NO_ORDER = { order_number: null, order: null };

  it("is locked for a custom role, saying only an Owner or Admin can change it", async () => {
    await mount(false, HAND_FINISHED, NO_ORDER);
    expect(picker()?.disabled).toBe(true);
    expect(field().textContent).toContain("Finished by Staff, so only an Owner or Admin can change who measured.");
    expect(field().textContent).not.toContain("stays as sent");
  });

  it("stays locked for a custom role after Request payment moves it on", async () => {
    await mount(false, { ...HAND_FINISHED, status: "assigned" }, NO_ORDER);
    expect(picker()?.disabled).toBe(true);
  });

  it("is open to an Owner or Admin among Staff profiles only, says why, and saves the pick", async () => {
    await mount(true, HAND_FINISHED, NO_ORDER);
    expect(picker()?.disabled).toBe(false);
    expect(options()).toEqual(["Wei", "Jess"]);
    expect(field().textContent).toContain(
      "Finished by Staff, so only another Staff profile can be picked: switching to the customer would change the measurement fee.",
    );
    await choose("Jess");
    expect(posts).toEqual([{ id: "r1", data: {}, measuredBy: { type: "staff", staffId: JESS } }]);
  });

  it("stays locked for an Owner or Admin when the customer measured, with the fee as the reason", async () => {
    await mount(true, { ...HAND_FINISHED, measured_by_type: "by_user", measured_by_staff_id: null }, NO_ORDER);
    expect(picker()?.disabled).toBe(true);
    expect(field().textContent).toContain("Measured by the customer, so it stays: switching to Staff would add the measurement fee.");
  });

  it("is the same Mbolster card, locked for a custom role", async () => {
    await mount(
      false,
      { ...HAND_FINISHED, product_type: "bolster", suggested_size: null, suggested_tier: null, assigned_size: null, assigned_tier: null, assigned_length: "medium" },
      NO_ORDER,
    );
    expect(picker()?.disabled).toBe(true);
    expect(field().textContent).toContain("only an Owner or Admin can change who measured");
  });
});
