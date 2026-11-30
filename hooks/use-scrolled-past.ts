import * as React from "react";

export function useScrolledPast<T extends Element>(): [React.RefCallback<T>, boolean] {
  const [past, setPast] = React.useState(false);

  const ref = React.useCallback((el: T | null) => {
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((entries) => {
      const latest = entries[entries.length - 1];
      if (latest) setPast(!latest.isIntersecting && latest.boundingClientRect.bottom <= 0);
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      setPast(false);
    };
  }, []);

  return [ref, past];
}
