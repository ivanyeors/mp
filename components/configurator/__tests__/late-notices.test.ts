// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";

import { reviewNotices } from "../late-notices";

const stopLikeAnUnhydratedPage = (event: Event) => event.stopPropagation();
const notice = () => document.querySelector("[role=alert]");
const again = () => document.querySelector<HTMLButtonElement>("[role=alert] button")!;

afterEach(() => document.removeEventListener("click", stopLikeAnUnhydratedPage, true));

it("takes Try again on a page that has not hydrated, once per notice, and leaves when the page opens", async () => {
  document.addEventListener("click", stopLikeAnUnhydratedPage, true);
  const tryAgain = vi.fn();
  let open!: () => void;
  const arrived = new Promise<void>((resolve) => (open = resolve));
  reviewNotices.pageStuck({ tryAgain, arrived });
  document.body.click();
  expect(tryAgain).not.toHaveBeenCalled();
  again().click();
  again().click();
  expect(tryAgain).toHaveBeenCalledTimes(1);
  reviewNotices.pageStuck({ tryAgain, arrived });
  expect(document.querySelectorAll("[role=alert]")).toHaveLength(1);
  again().click();
  expect(tryAgain).toHaveBeenCalledTimes(2);
  open();
  await arrived;
  expect(notice()).toBeNull();
});

it("loads a stuck page again when the browser brings it back from its cache, and only then", async () => {
  const reload = vi.fn();
  vi.stubGlobal("location", { ...window.location, reload });
  let open!: () => void;
  const arrived = new Promise<void>((resolve) => (open = resolve));
  const comesBack = (persisted: boolean) => window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted }));
  reviewNotices.pageStuck({ tryAgain: () => undefined, arrived });
  comesBack(false);
  expect(reload).not.toHaveBeenCalled();
  comesBack(true);
  expect(reload).toHaveBeenCalledTimes(1);
  open();
  await arrived;
  comesBack(true);
  expect(reload).toHaveBeenCalledTimes(1);
  vi.unstubAllGlobals();
});
