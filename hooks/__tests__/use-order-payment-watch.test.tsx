// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  FAILED_CHECKS_BEFORE_STALE,
  ORDER_PAYMENT_POLL_MS,
  useOrderPaymentWatch,
  type OrderRow,
} from "../use-order-payment-watch";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
let answers: (() => Response | Promise<Response>)[];
let fetchMock: ReturnType<typeof vi.fn>;
let visibility: DocumentVisibilityState;

const paid = (row: OrderRow) => Boolean(row.paid_at);
const ok = (row: OrderRow) => () => new Response(JSON.stringify({ row }), { status: 200 });
const unpaid = ok({ status: "pending", paid_at: null });
const paidRow = { status: "confirmed", paid_at: "2026-12-18T14:43:00Z" };

beforeEach(() => {
  vi.useFakeTimers();
  answers = [];
  visibility = "visible";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
  fetchMock = vi.fn(async () => (answers.shift() ?? unpaid)());
  vi.stubGlobal("fetch", fetchMock);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function Probe({ id, onSettled }: { id: string | null; onSettled?: (row: OrderRow) => void }) {
  const watch = useOrderPaymentWatch(id, paid, onSettled);
  return (
    <button type="button" onClick={watch.checkNow}>
      {JSON.stringify({ row: watch.row, checked: watch.checkedAt !== null, failing: watch.failing })}
    </button>
  );
}
const shown = () => JSON.parse(host.textContent ?? "{}");
const tick = async (ms = ORDER_PAYMENT_POLL_MS) => act(async () => vi.advanceTimersByTimeAsync(ms));

describe("useOrderPaymentWatch", () => {
  it("checks the admin order now and every few seconds, then stops and tells once when it is paid", async () => {
    const onSettled = vi.fn();
    answers = [unpaid, unpaid, ok(paidRow)];
    await act(async () => root.render(<Probe id="o1" onSettled={onSettled} />));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toBe("/api/shop/orders/o1");
    expect(shown()).toMatchObject({ checked: true, failing: false });

    await tick();
    await tick();
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(shown().row).toEqual(paidRow);
    expect(onSettled).toHaveBeenCalledTimes(1);
    expect(onSettled).toHaveBeenCalledWith(paidRow);

    await tick();
    await tick();
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(onSettled).toHaveBeenCalledTimes(1);
  });

  it("checks nothing without an order", async () => {
    await act(async () => root.render(<Probe id={null} />));
    await tick();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it(`says it is failing only after ${FAILED_CHECKS_BEFORE_STALE} failed checks in a row, and recovers`, async () => {
    const down = () => new Response("{}", { status: 503 });
    const offline = () => Promise.reject(new TypeError("Failed to fetch"));
    answers = [unpaid, down, offline];
    await act(async () => root.render(<Probe id="o1" />));
    await tick();
    await tick();
    expect(shown()).toMatchObject({ failing: false, checked: true });
    answers = [down];
    await tick();
    expect(shown()).toMatchObject({ failing: true, row: { status: "pending" } });
    await tick();
    expect(shown()).toMatchObject({ failing: false });
  });

  it("checks at once on Check now", async () => {
    await act(async () => root.render(<Probe id="o1" />));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await act(async () => host.querySelector("button")!.click());
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("pauses while the tab is hidden and checks as soon as it is shown again", async () => {
    await act(async () => root.render(<Probe id="o1" />));
    visibility = "hidden";
    await tick();
    await tick();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(shown().failing).toBe(false);
    visibility = "visible";
    await act(async () => document.dispatchEvent(new Event("visibilitychange")));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("starts again on Check now after it stopped on a paid order that then turned out unpaid", async () => {
    const onSettled = vi.fn();
    answers = [ok(paidRow)];
    await act(async () => root.render(<Probe id="o1" onSettled={onSettled} />));
    await tick();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await act(async () => host.querySelector("button")!.click());
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(shown().row).toEqual({ status: "pending", paid_at: null });
    await tick();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("starts afresh when it is turned off and on again for the same order", async () => {
    answers = [ok(paidRow)];
    await act(async () => root.render(<Probe id="o1" />));
    await act(async () => root.render(<Probe id={null} />));
    expect(shown().row).toBeNull();
    await act(async () => root.render(<Probe id="o1" />));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await tick();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("drops an answer that arrives after the order changed", async () => {
    let release: (r: Response) => void = () => {};
    answers = [() => new Promise<Response>((resolve) => (release = resolve))];
    const onSettled = vi.fn();
    await act(async () => root.render(<Probe id="o1" onSettled={onSettled} />));
    await act(async () => root.render(<Probe id="o2" onSettled={onSettled} />));
    await act(async () => release(new Response(JSON.stringify({ row: paidRow }), { status: 200 })));
    expect(onSettled).not.toHaveBeenCalled();
    expect(shown().row).toEqual({ status: "pending", paid_at: null });
  });
});
