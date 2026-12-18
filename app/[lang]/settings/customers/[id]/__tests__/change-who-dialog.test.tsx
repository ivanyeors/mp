// @vitest-environment jsdom
import { click, settle } from "@/components/block-editor/__tests__/dom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SLEEPER_CHOICE } from "@/lib/configurator/pillow-for-picker";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { LinkCustomerDialog } = await import("@/app/[lang]/settings/results/link-customer-dialog");

const GRACE = "c-grace";
const ETHAN = "s-ethan";
const MUM = "s-mum";

let posts: { url: string; body: unknown }[];
let asked: string[];
let onLinked: ReturnType<typeof vi.fn<() => void>>;
let root: Root | null = null;

beforeEach(async () => {
  posts = [];
  asked = [];
  onLinked = vi.fn<() => void>();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        posts.push({ url, body: JSON.parse(String(init.body)) });
        return { ok: true, status: 200, json: async () => ({ customerId: GRACE, resultIds: ["r1"], email: "grace@example.test" }) };
      }
      asked.push(url);
      return { ok: false, status: 404, json: async () => ({}) };
    }),
  );
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root!.render(
      <LinkCustomerDialog
        resultId="r1"
        pair={false}
        resultName="Ethan Teo"
        canNamePillows
        preset={{
          customer: { id: GRACE, name: "Grace Teo", email: "grace@example.test", phone: "9123 0101" },
          holder: "Grace Teo",
          sleepers: [
            { id: ETHAN, name: "Ethan" },
            { id: MUM, name: "Mum" },
          ],
          choice: `${SLEEPER_CHOICE}${ETHAN}`,
        }}
        onClose={() => undefined}
        onLinked={onLinked}
      />,
    ),
  );
  await settle();
});

afterEach(async () => {
  act(() => root?.unmount());
  root = null;
  await settle();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const button = (text: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim() === text);

describe("Change who it's for, from the Customer page", () => {
  it("opens on this account's names, asks no one to pick a customer, and leaves the marketing box unticked", () => {
    expect(document.body.textContent).toContain("Change who it's for");
    expect(document.body.textContent).toContain("Who is this for?");
    expect(button("Link customer")).toBeUndefined();
    expect(asked).toEqual([]);
    expect(document.querySelector('[role="checkbox"]')?.getAttribute("aria-checked")).toBe("false");
  });

  it("saves the new person through the existing link endpoint, recording no consent", async () => {
    await click(button("For Mum")!);
    await click(button("Save")!);
    await settle();
    expect(posts).toEqual([
      { url: "/api/results/r1/customer", body: { mode: "link", customerId: GRACE, marketingEmail: false, pillowFor: { sleeperId: MUM } } },
    ]);
    expect(onLinked).toHaveBeenCalledTimes(1);
  });
});
