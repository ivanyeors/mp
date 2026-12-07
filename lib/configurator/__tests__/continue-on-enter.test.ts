import { describe, expect, it, vi } from "vitest";

import { enterContinues, type EnterKeyEvent } from "../continue-on-enter";

function press(overrides: Partial<Omit<EnterKeyEvent, "nativeEvent">> & { isComposing?: boolean } = {}) {
  const { isComposing = false, ...rest } = overrides;
  return {
    key: "Enter",
    keyCode: 13,
    repeat: false,
    nativeEvent: { isComposing },
    preventDefault: vi.fn(),
    ...rest,
  };
}

describe("enterContinues", () => {
  it("continues the step on Enter", () => {
    const e = press();
    expect(enterContinues(e, true)).toBe(true);
    expect(e.preventDefault).toHaveBeenCalledOnce();
  });

  it("does not continue while Continue is disabled, as the button does not", () => {
    expect(enterContinues(press(), false)).toBe(false);
  });

  it("ignores every other key", () => {
    for (const key of ["a", "1", ".", "Tab", "Escape", " "]) {
      const e = press({ key, keyCode: 0 });
      expect(enterContinues(e, true)).toBe(false);
      expect(e.preventDefault).not.toHaveBeenCalled();
    }
  });

  it("leaves the Enter that picks a Chinese name in an input method alone", () => {
    const composing = press({ isComposing: true });
    const safariCommit = press({ keyCode: 229 });
    expect(enterContinues(composing, true)).toBe(false);
    expect(enterContinues(safariCommit, true)).toBe(false);
    expect(composing.preventDefault).not.toHaveBeenCalled();
    expect(safariCommit.preventDefault).not.toHaveBeenCalled();
  });

  it("does not skip steps when Enter is held down", () => {
    const held = press({ repeat: true });
    expect(enterContinues(held, true)).toBe(false);
    expect(held.preventDefault).toHaveBeenCalledOnce();
  });
});
