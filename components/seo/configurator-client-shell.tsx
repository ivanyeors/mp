import type { ReactNode } from "react";

export function ConfiguratorClientShell({ children }: { children: ReactNode }) {
  return (
    <div className="opacity-100 transition-opacity duration-300 ease-[cubic-bezier(0.42,0,0.58,1)] starting:opacity-[0.01]">
      {children}
    </div>
  );
}
