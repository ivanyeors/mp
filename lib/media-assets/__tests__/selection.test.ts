import { describe, expect, it } from "vitest";
import {
  NO_SELECTION,
  pruneSelection,
  selectAll,
  selectRange,
  toggleSelected,
  type Selection,
} from "@/lib/media-assets/selection";

const ORDER = ["a", "b", "c", "d", "e", "f"];
const ids = (s: Selection) => [...s.ids].sort();

describe("toggleSelected", () => {
  it("adds, then removes, and remembers the last toggled as the anchor", () => {
    const one = toggleSelected(NO_SELECTION, "c");
    expect(ids(one)).toEqual(["c"]);
    expect(one.anchor).toBe("c");
    const none = toggleSelected(one, "c");
    expect(ids(none)).toEqual([]);
    expect(none.anchor).toBe("c");
  });

  it("does not change the selection it was given", () => {
    const before = toggleSelected(NO_SELECTION, "a");
    toggleSelected(before, "b");
    expect(ids(before)).toEqual(["a"]);
    expect(NO_SELECTION.ids.size).toBe(0);
  });
});

describe("selectRange", () => {
  it("selects from the last toggled to this one over the filtered order", () => {
    const s = selectRange(toggleSelected(NO_SELECTION, "b"), "e", ORDER);
    expect(ids(s)).toEqual(["b", "c", "d", "e"]);
    expect(s.anchor).toBe("e");
  });

  it("works backwards", () => {
    const s = selectRange(toggleSelected(NO_SELECTION, "e"), "b", ORDER);
    expect(ids(s)).toEqual(["b", "c", "d", "e"]);
  });

  it("follows the order it is given, not the order ids were selected or the alphabet", () => {
    const filtered = ["f", "a", "d", "b"];
    const s = selectRange(toggleSelected(NO_SELECTION, "a"), "b", filtered);
    expect(ids(s)).toEqual(["a", "b", "d"]);
    expect(s.ids.has("c")).toBe(false);
  });

  it("keeps what was selected outside the range", () => {
    const start = toggleSelected(toggleSelected(NO_SELECTION, "a"), "d");
    const s = selectRange(start, "f", ORDER);
    expect(ids(s)).toEqual(["a", "d", "e", "f"]);
  });

  it("clears the range when the clicked one was already selected", () => {
    const all = selectAll(NO_SELECTION, ORDER);
    const anchored = toggleSelected(toggleSelected(all, "b"), "b");
    const s = selectRange(anchored, "d", ORDER);
    expect(ids(s)).toEqual(["a", "e", "f"]);
  });

  it("toggles just the one when there is no anchor, or the anchor is filtered out", () => {
    expect(ids(selectRange(NO_SELECTION, "c", ORDER))).toEqual(["c"]);
    const hiddenAnchor = toggleSelected(NO_SELECTION, "z");
    expect(ids(selectRange(hiddenAnchor, "c", ORDER))).toEqual(["c", "z"]);
  });
});

describe("selectAll", () => {
  it("selects exactly the filtered ids given", () => {
    const s = selectAll(toggleSelected(NO_SELECTION, "z"), ["b", "d"]);
    expect(ids(s)).toEqual(["b", "d"]);
    expect(s.anchor).toBeNull();
  });

  it("keeps the anchor when it is among them", () => {
    expect(selectAll(toggleSelected(NO_SELECTION, "b"), ORDER).anchor).toBe("b");
  });
});

describe("pruneSelection", () => {
  it("keeps the selected files still shown and drops the others", () => {
    const s = selectAll(NO_SELECTION, ["a", "b", "c"]);
    const pruned = pruneSelection(s, ["b", "c", "x"]);
    expect(ids(pruned)).toEqual(["b", "c"]);
  });

  it("drops an anchor that is no longer shown", () => {
    const s = toggleSelected(toggleSelected(NO_SELECTION, "a"), "b");
    expect(pruneSelection(s, ["a"]).anchor).toBeNull();
    expect(pruneSelection(s, ["a", "b"]).anchor).toBe("b");
  });

  it("returns the same selection when nothing changes, so a re-render can tell", () => {
    const s = toggleSelected(NO_SELECTION, "a");
    expect(pruneSelection(s, ORDER)).toBe(s);
    expect(pruneSelection(NO_SELECTION, [])).toBe(NO_SELECTION);
  });
});
