// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import "@/components/block-editor/__tests__/dom";

const h = vi.hoisted(() => ({
  toast: { success: vi.fn(), error: vi.fn(), message: vi.fn(), warning: vi.fn() },
  linkAnswer: { status: 200, body: {} as Record<string, unknown> },
}));
vi.mock("sonner", () => ({ toast: h.toast }));

const { ResultCustomerPanel } = await import("../[id]/result-customer-panel");

const JOHNNY = {
  id: "c-johnny",
  first_name: "Johnny",
  last_name: null,
  email: "johnny@example.test",
  phone: "+65 9123 4567",
  lifecycle_stage: "lead",
};
const STAYED =
  "The Mpillow stayed linked to johnny@example.test, but the Mbolster didn't link. Reload, then link the Mbolster again.";

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const answer = String(url).startsWith("/api/shop/customers?")
        ? { status: 200, body: { rows: [JOHNNY] } }
        : h.linkAnswer;
      return { ok: answer.status < 300, status: answer.status, json: async () => answer.body };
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

const onChanged = vi.fn();
const mountPanel = async () => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <ResultCustomerPanel
        resultId="r1"
        resultName="Mei Tan"
        resultEmail={null}
        resultPhone={null}
        editable
        customer={null}
        canEdit
        customerHref={(id) => `/en-sg/settings/customers/${id}`}
        onChanged={onChanged}
      />,
    ),
  );
};

const page = () => document.body.textContent ?? "";
const button = (label: string) =>
  [...document.body.querySelectorAll("button")].find((b) => b.textContent?.trim() === label)!;
const click = (el: Element) => act(async () => el.dispatchEvent(new MouseEvent("click", { bubbles: true })));
const linkJohnny = async () => {
  await mountPanel();
  await click(button("Link existing"));
  const box = document.getElementById("customer-search") as HTMLInputElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(box, "johnny");
    box.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(() => new Promise<void>((r) => setTimeout(r, 400)));
  await click(document.querySelector('[role="option"]')!);
  await click(button("Link customer"));
};

const NOT_AUDITED = "Its Audit Log entry couldn't be written, so it can't be unlinked from here. Tell the owner.";

describe("Result customer panel when its link's Audit Log entry wasn't written", () => {
  it("warns that it can't be unlinked from here, instead of a plain success", async () => {
    h.linkAnswer = {
      status: 200,
      body: { ok: true, customerId: "c-johnny", email: "johnny@example.test", resultIds: ["r1"], notice: NOT_AUDITED },
    };
    await linkJohnny();
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(h.toast.warning).toHaveBeenCalledWith(`Linked to the customer. ${NOT_AUDITED}`);
    expect(h.toast.success).not.toHaveBeenCalled();
  });

  it("a link with its entry written is a plain success", async () => {
    h.linkAnswer = {
      status: 200,
      body: { ok: true, customerId: "c-johnny", email: "johnny@example.test", resultIds: ["r1"], notice: null },
    };
    await linkJohnny();
    expect(h.toast.success).toHaveBeenCalledWith("Linked to the customer.");
    expect(h.toast.warning).not.toHaveBeenCalled();
  });
});

describe("Result customer panel when one build of a pair stayed linked", () => {
  it("refreshes the page, closes the dialog and still says what didn't link", async () => {
    h.linkAnswer = {
      status: 409,
      body: { error: STAYED, customerId: "c-johnny", email: "johnny@example.test", resultIds: ["r1"] },
    };
    await linkJohnny();
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(h.toast.error).toHaveBeenCalledWith(STAYED);
    expect(h.toast.success).not.toHaveBeenCalled();
    expect(page()).not.toContain("Customer for this Result");
  });

  it("says so when its Audit Log entry wasn't written, beside what didn't link", async () => {
    h.linkAnswer = {
      status: 409,
      body: { error: STAYED, customerId: "c-johnny", email: "johnny@example.test", resultIds: ["r1"], notice: NOT_AUDITED },
    };
    await linkJohnny();
    expect(h.toast.error).toHaveBeenCalledWith(STAYED);
    expect(h.toast.warning).toHaveBeenCalledWith(NOT_AUDITED);
  });

  it("keeps the dialog open on a refusal that linked nothing, and does not refresh", async () => {
    h.linkAnswer = { status: 409, body: { error: "This Result changed. Reload and try again." } };
    await linkJohnny();
    expect(onChanged).not.toHaveBeenCalled();
    expect(h.toast.error).not.toHaveBeenCalled();
    expect(page()).toContain("Customer for this Result");
    expect(page()).toContain("This Result changed. Reload and try again.");
  });
});
