// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { useKeyedLoad } from "../use-keyed-load";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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

type Deferred = { resolve: (value: string) => void; reject: (error: Error) => void };

function Probe({ k, pending }: { k: string; pending: Map<string, Deferred> }) {
  const { data, error, loading, last, reload } = useKeyedLoad(
    k,
    () => new Promise<string>((resolve, reject) => pending.set(k, { resolve, reject })),
  );
  return (
    <button type="button" onClick={reload}>
      {JSON.stringify({ data, error, loading, last })}
    </button>
  );
}

const shown = () => JSON.parse(host.textContent ?? "{}");

describe("useKeyedLoad", () => {
  it("loads for its key and keeps the last result on show while the next key loads", async () => {
    const pending = new Map<string, Deferred>();
    await act(async () => root.render(<Probe k="a" pending={pending} />));
    expect(shown()).toEqual({ data: null, error: null, loading: true, last: null });

    await act(async () => pending.get("a")!.resolve("A"));
    expect(shown()).toEqual({ data: "A", error: null, loading: false, last: "A" });

    await act(async () => root.render(<Probe k="b" pending={pending} />));
    expect(shown()).toEqual({ data: null, error: null, loading: true, last: "A" });
  });

  it("drops an answer that arrives after the key has moved on", async () => {
    const pending = new Map<string, Deferred>();
    await act(async () => root.render(<Probe k="a" pending={pending} />));
    const stale = pending.get("a")!;
    await act(async () => root.render(<Probe k="b" pending={pending} />));
    await act(async () => stale.resolve("late A"));
    expect(shown()).toMatchObject({ data: null, loading: true, last: null });
    await act(async () => pending.get("b")!.resolve("B"));
    expect(shown()).toMatchObject({ data: "B", loading: false });
  });

  it("reports a failure as an error, and reload asks again", async () => {
    const pending = new Map<string, Deferred>();
    await act(async () => root.render(<Probe k="a" pending={pending} />));
    await act(async () => pending.get("a")!.reject(new Error("boom")));
    expect(shown()).toMatchObject({ data: null, error: "boom", loading: false });

    pending.clear();
    await act(async () => host.querySelector("button")!.click());
    expect(shown()).toMatchObject({ error: null, loading: true });
    await act(async () => pending.get("a")!.resolve("A"));
    expect(shown()).toMatchObject({ data: "A", error: null, loading: false });
  });
});
