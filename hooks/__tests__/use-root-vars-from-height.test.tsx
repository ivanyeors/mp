// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { useRootVarsFromHeight } from "../use-root-vars-from-height";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const vars = (height: number) => ({ "--test-bar-height": `${height + 8}px`, "--test-flag": "0px" });

function Bar() {
  const ref = useRootVarsFromHeight<HTMLDivElement>(vars);
  return <div ref={ref}>bar</div>;
}

let root: Root | null = null;
const host = document.createElement("div");
const read = (name: string) => document.documentElement.style.getPropertyValue(name);

afterEach(() => {
  act(() => root?.unmount());
  root = null;
});

describe("useRootVarsFromHeight", () => {
  it("publishes the element's vars on <html> while it is mounted and removes them after", () => {
    root = createRoot(host);
    act(() => root!.render(<Bar />));
    expect(read("--test-bar-height")).toBe("8px");
    expect(read("--test-flag")).toBe("0px");

    act(() => root!.render(<p>no bar</p>));
    expect(read("--test-bar-height")).toBe("");
    expect(read("--test-flag")).toBe("");
  });
});
