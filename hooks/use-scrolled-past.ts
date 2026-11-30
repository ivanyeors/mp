import * as React from "react";

export function useScrolledPast<T extends Element>(): [React.RefCallback<T>, boolean] {
  const [past, setPast] = React.useState(false);

  const ref = React.useCallback((el: T | null) => {
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry) setPast(!entry.isIntersecting && entry.boundingClientRect.bottom <= 0);
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      setPast(false);
    };
  }, []);

  return [ref, past];
}
