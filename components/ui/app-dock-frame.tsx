"use client";

import * as React from "react";
import { isNearDocumentBottom } from "@/components/ui/app-dock-visibility";
import { useIsMobile } from "@/hooks/use-mobile";
import { pinToScreenBottom } from "@/hooks/use-screen-bottom-pin";

/** Where a dock sits: the public one and the Admin Panel's are never on screen together. */
export function DockFrame({ children }: { children: React.ReactNode }) {
  const isMobile = useIsMobile();
  const [isHidden, setIsHidden] = React.useState(false);

  // Publish the rendered dock height so `--mobile-bottom-clearance` tracks the
  // real chrome instead of a hard-coded estimate. Measure the toolbar panel,
  // whose height is static; the wrapper's height is the hover-magnification
  // spring, which touch browsers also trigger via synthesized mouse events.
  const dockRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const root = document.documentElement;
    const panel = dockRef.current?.querySelector<HTMLElement>('[role="toolbar"]');
    if (!isMobile || !panel || typeof ResizeObserver === "undefined") {
      root.style.removeProperty("--mobile-dock-height");
      return;
    }
    const publish = () => {
      const height = panel.getBoundingClientRect().height;
      if (height > 0) root.style.setProperty("--mobile-dock-height", `${Math.round(height)}px`);
    };
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(panel);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--mobile-dock-height");
    };
  }, [isMobile]);

  // On iOS, keep the dock on the screen's bottom edge once a keyboard has been
  // and gone (useScreenBottomPin).
  React.useEffect(() => {
    const el = dockRef.current;
    return el ? pinToScreenBottom(el) : undefined;
  }, []);

  React.useEffect(() => {
    let lastY = window.scrollY;

    const onScroll = () => {
      const y = window.scrollY;
      const delta = y - lastY;

      if (
        y < 24 ||
        isNearDocumentBottom(
          window.innerHeight,
          y,
          document.documentElement.scrollHeight,
        )
      ) {
        setIsHidden(false);
        lastY = y;
        return;
      }

      if (delta > 6) setIsHidden(true);
      if (delta < -6) setIsHidden(false);

      lastY = y;
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <div
      ref={dockRef}
      className={`app-dock fixed left-1/2 max-w-full -translate-x-1/2 z-50 transition-transform duration-200 ease-out ${isHidden ? "translate-y-24 opacity-0" : "translate-y-0 opacity-100"
        }`}
      style={{
        bottom:
          "calc(var(--mobile-dock-offset) + var(--safe-bottom) - var(--screen-pin-offset, 0px))",
      }}
    >
      {children}
    </div>
  );
}
