// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import "@/components/block-editor/__tests__/dom";

const viewport = { mobile: false };
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => viewport.mobile }));

const { PartnerField, RateKindField } = await import("../partner-self-purchase-fields");

const CLINIC = { id: "p-clinic", name: "Clinic" };
const STUDIO = { id: "p-studio", name: "Studio" };

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const show = (partners = [CLINIC, STUDIO]) =>
  act(() =>
    root.render(
      <form>
        <PartnerField partners={partners} />
        <RateKindField />
        <input name="amount" defaultValue="20" />
      </form>,
    ),
  );
const form = () => host.querySelector("form")!;
const posted = () => Object.fromEntries(new FormData(form()));
const shown = () => [...host.querySelectorAll('button[role="combobox"]')].map((b) => b.textContent);
const choose = (field: string, value: string) => {
  const trigger = host.querySelector<HTMLButtonElement>(`#${field}`)!;
  act(() => {
    trigger.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, ctrlKey: false }));
    if (!document.querySelector("[data-value]")) trigger.click();
  });
  act(() => document.querySelector<HTMLElement>(`[data-value="${value}"]`)!.click());
};

for (const mobile of [false, true]) {
  describe(`The partner self-purchase rate form's dropdowns (${mobile ? "phone" : "desktop"})`, () => {
    beforeEach(() => {
      viewport.mobile = mobile;
    });

    it("posts no partner and the percent kind until one is chosen, and the browser blocks that submit", () => {
      show();
      expect(posted()).toEqual({ partner_id: "", kind: "percent", amount: "20" });
      expect(form().checkValidity()).toBe(false);
      expect(shown()).toEqual(["Select partner", "Percent off MSRP"]);
    });

    it("posts the chosen partner and kind, once each", () => {
      show();
      choose("self-purchase-partner", STUDIO.id);
      choose("self-purchase-kind", "flat");
      expect([...new FormData(form())]).toEqual([
        ["partner_id", STUDIO.id],
        ["kind", "flat"],
        ["amount", "20"],
      ]);
      expect(form().checkValidity()).toBe(true);
      expect(shown()).toEqual(["Studio", "Flat $ off per unit"]);
    });

    it("goes back to no partner and percent when the form resets, as it does after a save", () => {
      show();
      choose("self-purchase-partner", CLINIC.id);
      choose("self-purchase-kind", "flat");
      act(() => form().reset());
      expect(posted()).toEqual({ partner_id: "", kind: "percent", amount: "20" });
      expect(form().checkValidity()).toBe(false);
      expect(shown()).toEqual(["Select partner", "Percent off MSRP"]);
    });

    it("posts no partner once the chosen one is no longer in the list", () => {
      show();
      choose("self-purchase-partner", CLINIC.id);
      show([STUDIO]);
      expect(posted().partner_id).toBe("");
      expect(form().checkValidity()).toBe(false);
      expect(shown()[0]).toBe("Select partner");
    });
  });
}
