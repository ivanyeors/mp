// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WhoIsThisFor } from "../who-is-this-for";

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

const radio = (host: HTMLElement, label: string) =>
  [...host.querySelectorAll("label")].find((l) => l.textContent === label)!.querySelector("input")!;
const button = (host: HTMLElement, text: string) => [...host.querySelectorAll("button")].find((b) => b.textContent === text)!;

describe("WhoIsThisFor", () => {
  it("choosing an option writes nothing; only Save does", async () => {
    const { save, remove, host } = mount();
    expect(button(host, "Save").disabled).toBe(true);
    act(() => radio(host, "Mum").click());
    act(() => radio(host, "Me").click());
    act(() => radio(host, "Someone else").click());
    act(() => radio(host, "Mum").click());
    expect(save).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
    await act(async () => button(host, "Save").click());
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith({ orderItemId: "i1", unit: 1, choice: { kind: "person", sleeperId: "s-mum" } });
  });

  it("offers Me, each person on the account and Someone else, with a name field for someone new", async () => {
    const { save, host } = mount();
    expect([...host.querySelectorAll("label")].map((l) => l.textContent)).toEqual(["Me", "Mum", "Someone else"]);
    act(() => radio(host, "Someone else").click());
    const input = host.querySelector<HTMLInputElement>('input[aria-label="Name or nickname"]')!;
    expect(input).not.toBeNull();
    act(() => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      set.call(input, "Grandpa");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => button(host, "Save").click());
    expect(save).toHaveBeenCalledWith({ orderItemId: "i1", unit: 1, choice: { kind: "name", name: "Grandpa" } });
  });

  it("a unit Staff named opens filled in and still needs Save", () => {
    const { save, host } = mount({ suggested: { sleeperId: "s-mum", name: "Mum" } });
    expect(radio(host, "Mum").checked).toBe(true);
    expect(button(host, "Save").disabled).toBe(false);
    expect(host.textContent).toContain("Save to confirm it.");
    expect(save).not.toHaveBeenCalled();
  });

  it("a saved unit shows For <name>, Change and Remove; Remove calls remove only", async () => {
    const { save, remove, host } = mount({ saved: { sleeperId: "s-mum", name: "Mum" }, of: 2, unit: 2 });
    expect(host.textContent).toContain("For Mum (2 of 2)");
    await act(async () => button(host, "Remove").click());
    expect(remove).toHaveBeenCalledWith({ orderItemId: "i1", unit: 2 });
    expect(save).not.toHaveBeenCalled();
  });

  it("Me saved reads For you, and never says Sleeper", () => {
    const html = renderToString(
      <WhoIsThisFor orderItemId="i1" unit={1} of={1} people={people} saved={{ sleeperId: null, name: null }} suggested={null} save={vi.fn()} remove={vi.fn()} />,
    );
    expect(html).toContain("For <span");
    expect(html).toContain(">you<");
    expect(html.toLowerCase()).not.toContain("sleeper");
    const open = renderToString(
      <WhoIsThisFor orderItemId="i1" unit={1} of={1} people={people} saved={null} suggested={null} save={vi.fn()} remove={vi.fn()} />,
    );
    expect(open).toContain("Who is this for?");
    expect(open.toLowerCase()).not.toContain("sleeper");
  });

  it("offers the points beside Who is this for? on a unit not yet paid for, and says what the Save earned", async () => {
    const { save, remove, host } = mount({ earn: 10 });
    expect(host.textContent).toContain("Earn 10 points");
    save.mockResolvedValue({ ok: true, points: 10 });
    act(() => radio(host, "Me").click());
    await act(async () => button(host, "Save").click());
    act(() =>
      root!.render(
        <WhoIsThisFor orderItemId="i1" unit={1} of={1} people={people} saved={{ sleeperId: null, name: null }} suggested={null} save={save} remove={remove} earn={10} />,
      ),
    );
    expect(host.textContent).toContain("For you");
    expect(host.textContent).toContain("+10 points");
    await act(async () => button(host, "Change").click());
    expect(host.textContent).not.toContain("Earn 10 points");
  });

  it("shows no points when there is nothing to earn, or the Save paid nothing", async () => {
    const { save, host } = mount({ earn: null });
    expect(host.textContent).not.toMatch(/points/i);
    act(() => radio(host, "Me").click());
    await act(async () => button(host, "Save").click());
    expect(save).toHaveBeenCalled();
    expect(host.textContent).not.toMatch(/points/i);
  });
});
