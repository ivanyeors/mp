// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WhoIsThisFor } from "../who-is-this-for";
import { WhoIsThisForSection, whoSummary } from "../who-is-this-for-section";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  document.body.innerHTML = "";
});

const people = [{ id: "s-mum", name: "Mum" }];

function mount(props: Partial<Parameters<typeof WhoIsThisFor>[0]> = {}) {
  const save = vi.fn().mockResolvedValue({ ok: true });
  const remove = vi.fn().mockResolvedValue({ ok: true });
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() =>
    root!.render(
      <WhoIsThisFor orderItemId="i1" unit={1} of={1} people={people} saved={null} suggested={null} save={save} remove={remove} {...props} />,
    ),
  );
  return { save, remove, host };
}

const button = (host: HTMLElement, text: string) => [...host.querySelectorAll("button")].find((b) => b.textContent === text)!;
const field = (host: HTMLElement) => host.querySelector<HTMLInputElement>('input[aria-label^="Who is this for?"]')!;
const type = (host: HTMLElement, value: string) =>
  act(() => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    set.call(field(host), value);
    field(host).dispatchEvent(new Event("input", { bubbles: true }));
  });

describe("WhoIsThisFor", () => {
  it("is one text field and Save: typing writes nothing, Save sends the trimmed name once", async () => {
    const { save, remove, host } = mount();
    expect(host.querySelectorAll('input[type="radio"]').length).toBe(0);
    expect(host.querySelectorAll("input").length).toBe(1);
    expect(button(host, "Save").disabled).toBe(true);
    type(host, "  ");
    expect(button(host, "Save").disabled).toBe(true);
    type(host, " Grandpa ");
    expect(save).not.toHaveBeenCalled();
    await act(async () => button(host, "Save").click());
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith({ orderItemId: "i1", unit: 1, choice: { kind: "name", name: "Grandpa" } });
    expect(remove).not.toHaveBeenCalled();
    expect(button(host, "Save").disabled).toBe(true);
  });

  it("suggests Me and each person on the account as the customer types", () => {
    const { host } = mount();
    expect([...host.querySelectorAll("datalist option")].map((o) => o.getAttribute("value"))).toEqual(["Me", "Mum"]);
  });

  it("a unit Staff named opens filled in and still needs Save", () => {
    const { save, host } = mount({ suggested: { sleeperId: "s-mum", name: "Mum" } });
    expect(field(host).value).toBe("Mum");
    expect(button(host, "Save").disabled).toBe(false);
    expect(button(host, "Remove")).toBeUndefined();
    expect(save).not.toHaveBeenCalled();
  });

  it("a saved unit shows its name with Save off until it changes; Remove calls remove only and empties the field", async () => {
    const { save, remove, host } = mount({ saved: { sleeperId: "s-mum", name: "Mum" }, of: 2, unit: 2 });
    expect(field(host).value).toBe("Mum");
    expect(field(host).getAttribute("aria-label")).toBe("Who is this for? (2 of 2)");
    expect(button(host, "Save").disabled).toBe(true);
    await act(async () => button(host, "Remove").click());
    expect(remove).toHaveBeenCalledWith({ orderItemId: "i1", unit: 2 });
    expect(save).not.toHaveBeenCalled();
    expect(field(host).value).toBe("");
  });

  it("Me saved reads Me, and never says Sleeper", () => {
    const html = renderToString(
      <WhoIsThisFor orderItemId="i1" unit={1} of={1} people={people} saved={{ sleeperId: null, name: null }} suggested={null} save={vi.fn()} remove={vi.fn()} />,
    );
    expect(html).toContain('value="Me"');
    expect(html.toLowerCase()).not.toContain("sleeper");
  });

  it("offers the points on a unit not yet paid for, and says what the Save earned", async () => {
    const { save, host } = mount({ earn: 10 });
    expect(host.textContent).toContain("earn 10 points");
    save.mockResolvedValue({ ok: true, points: 10 });
    type(host, "Me");
    await act(async () => button(host, "Save").click());
    expect(host.textContent).toContain("+10 points");
    expect(host.textContent).not.toContain("earn 10 points");
  });

  it("shows no points when there is nothing to earn, or the Save paid nothing", async () => {
    const { save, host } = mount({ earn: null });
    expect(host.textContent).not.toMatch(/points/i);
    type(host, "Me");
    await act(async () => button(host, "Save").click());
    expect(save).toHaveBeenCalled();
    expect(host.textContent).not.toMatch(/points/i);
  });

  it("a refused Save shows the reason and keeps what was typed", async () => {
    const { save, host } = mount();
    save.mockResolvedValue({ ok: false, error: "That one has been returned." });
    type(host, "Dad");
    await act(async () => button(host, "Save").click());
    expect(host.querySelector('[role="alert"]')!.textContent).toBe("That one has been returned.");
    expect(field(host).value).toBe("Dad");
    expect(button(host, "Save").disabled).toBe(false);
  });
});

const asked = (unit: number, saved: { sleeperId: string | null; name: string | null } | null, pointsPaid = false) => ({
  orderId: "o1",
  orderItemId: "i1",
  productType: "pillow" as const,
  title: "Mpillow Premium",
  unit,
  of: 2,
  saved,
  suggested: null,
  heldBy: null,
  pointsPaid,
});

describe("WhoIsThisForSection", () => {
  it("starts closed, and renders nothing for a line with no pillow or bolster", () => {
    const html = renderToString(
      <WhoIsThisForSection units={[asked(1, null), asked(2, null)]} people={people} earn={10} save={vi.fn()} remove={vi.fn()} />,
    );
    expect(html).toContain("<details");
    expect(html).not.toMatch(/<details[^>]*\sopen/);
    expect(html).toContain("Who is this for?");
    expect(renderToString(<WhoIsThisForSection units={[]} people={people} earn={10} save={vi.fn()} remove={vi.fn()} />)).toBe("");
  });

  it("the closed row says what is left to earn, then who it is for", () => {
    expect(whoSummary([asked(1, null), asked(2, null)], 10)).toBe("Earn 20 points");
    expect(whoSummary([asked(1, { sleeperId: null, name: null }), asked(2, null)], 10)).toBe("Earn 10 points");
    expect(whoSummary([asked(1, null, true), asked(2, null, true)], 10)).toBeNull();
    expect(whoSummary([asked(1, null)], null)).toBeNull();
    expect(whoSummary([asked(1, { sleeperId: null, name: null }), asked(2, { sleeperId: "s", name: "Mum" })], 10)).toBe("For you, Mum");
    expect(whoSummary([asked(1, { sleeperId: "s", name: "Mum" }), asked(2, { sleeperId: "s", name: "Mum" })], 10)).toBe("For Mum");
  });
});
