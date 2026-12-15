// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import { fieldErrorProps, firstFieldWithError, focusFirstFieldError } from "./focus-first-field-error";

const panel = (html: string) => {
  const root = document.createElement("div");
  root.innerHTML = html;
  document.body.append(root);
  return root;
};

afterEach(() => {
  document.body.innerHTML = "";
});

const FORM = `
  <div data-field-error-key="cover case" tabindex="-1" id="finish"></div>
  <input data-field-error-key="email" id="email" />
  <input data-field-error-key="phone" id="phone" />
  <div data-field-error-key="shipping" tabindex="-1" id="shipping"></div>
  <input data-field-error-key="postal_code" id="postal" />
`;

describe("firstFieldWithError", () => {
  it("picks the field that comes first on the page, not the first key in the error map", () => {
    const root = panel(FORM);
    expect(firstFieldWithError(root, { postal_code: "Postal code is required", phone: "Enter a valid mobile number" })?.id).toBe("phone");
  });

  it("matches any key of a field that covers several", () => {
    const root = panel(FORM);
    expect(firstFieldWithError(root, { case: "Choose a case", email: "Email is required" })?.id).toBe("finish");
  });

  it("finds nothing when no field on the page has an error", () => {
    const root = panel(FORM);
    expect(firstFieldWithError(root, {})).toBeNull();
    expect(firstFieldWithError(root, { nowhere: "x" })).toBeNull();
  });
});

describe("focusFirstFieldError", () => {
  it("focuses the first field with an error and scrolls it into the middle of the panel", () => {
    const root = panel(FORM);
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;

    const target = focusFirstFieldError(root, { shipping: "Choose a shipping method", postal_code: "Postal code is required" });

    expect(target?.id).toBe("shipping");
    expect(document.activeElement?.id).toBe("shipping");
    expect(scrolled).toHaveBeenCalledWith(expect.objectContaining({ block: "center" }));
  });

  it("leaves focus alone when nothing is wrong", () => {
    const root = panel(FORM);
    Element.prototype.scrollIntoView = vi.fn();
    expect(focusFirstFieldError(root, {})).toBeNull();
    expect(document.activeElement).toBe(document.body);
  });
});

describe("fieldErrorProps", () => {
  it("flags the field and points it at its message only while it has an error", () => {
    expect(fieldErrorProps("email", { email: "Email is required" })).toEqual({
      "data-field-error-key": "email",
      "aria-invalid": true,
      "aria-describedby": "field-error-email",
    });
    expect(fieldErrorProps("email", {})).toEqual({
      "data-field-error-key": "email",
      "aria-invalid": false,
      "aria-describedby": undefined,
    });
  });
});
