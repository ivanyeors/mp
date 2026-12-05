import * as React from "react";

export function useRootVarsFromHeight<T extends HTMLElement>(
  varsForHeight: (height: number) => Record<string, string>,
): React.RefCallback<T> {
  return React.useCallback(
    (el: T | null) => {
      if (!el) return;
      const root = document.documentElement;
      const publish = () => {
        for (const [name, value] of Object.entries(varsForHeight(el.getBoundingClientRect().height))) {
          root.style.setProperty(name, value);
        }
      };
      publish();
      const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(publish);
      observer?.observe(el);
      return () => {
        observer?.disconnect();
        for (const name of Object.keys(varsForHeight(0))) root.style.removeProperty(name);
      };
    },
    [varsForHeight],
  );
}
