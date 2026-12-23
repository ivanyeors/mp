"use client";

import { Toaster } from "sonner";

export function SonnerToaster() {
  return (
    <Toaster
      richColors
      position="top-right"
      mobileOffset={{
        top: "calc(var(--safe-top) + 0.75rem)",
        left: "0.75rem",
        right: "0.75rem",
      }}
    />
  );
}
