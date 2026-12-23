"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { Home, LogOut, Menu } from "lucide-react";
import { useIsMobile } from "@/hooks/use-mobile";
import { openAdminPanelMenu } from "@/lib/auth/admin-panel-menu";

const TOUCH_WRAP = "flex flex-col items-center max-md:min-h-11 max-md:min-w-11 max-md:justify-center";

function PlainItem({ children }: { children: ReactNode }) {
  return (
    <div
      className="relative inline-flex items-center justify-center aspect-square rounded-full bg-neutral-800/50 backdrop-blur-sm"
      tabIndex={0}
      role="button"
      aria-haspopup="true"
      style={{ width: 40 }}
    >
      <div className="flex items-center justify-center" style={{ width: 20 }}>
        {children}
      </div>
    </div>
  );
}

export function PlainAdminDock({ homeHref }: { homeHref: string }) {
  const isMobile = useIsMobile();
  return (
    <div className="mx-2 flex max-w-full items-end overflow-x-auto" style={{ scrollbarWidth: "none", height: 64 }}>
      <div
        className="mx-auto flex w-fit gap-2 md:gap-4 rounded-[35px] px-3 md:px-4 relative items-end pb-3"
        role="toolbar"
        aria-label="Application dock"
        style={{ height: 64 }}
      >
        <div
          className="absolute inset-0 rounded-[35px] -z-10"
          style={{
            backgroundImage:
              "linear-gradient(rgb(0, 23, 54) 0%, rgb(43, 105, 188) 100%), linear-gradient(90deg, rgb(7, 55, 120) 0%, rgb(7, 55, 120) 100%)",
          }}
        />
        <div
          className="absolute inset-0 pointer-events-none rounded-[35px] -z-10"
          style={{
            boxShadow:
              "inset 1px 1px 1.8px 0px rgba(194, 220, 255, 0.5), inset -4px 13px 28.4px 0px rgba(102, 167, 255, 0.5)",
          }}
        />
        <Link href={homeHref} className={TOUCH_WRAP}>
          <PlainItem>
            <Home className="h-full w-full text-neutral-300" />
          </PlainItem>
        </Link>
        {isMobile && (
          <button
            type="button"
            onClick={() => openAdminPanelMenu()}
            aria-label="Open Admin Panel menu"
            className={`border-none bg-transparent p-0 ${TOUCH_WRAP}`}
          >
            <PlainItem>
              <Menu className="h-full w-full text-neutral-300" />
            </PlainItem>
          </button>
        )}
        <form action={`/auth/signout?next=${encodeURIComponent(homeHref)}`} method="post">
          <button type="submit" className={`border-none bg-transparent p-0 ${TOUCH_WRAP}`} aria-label="Sign out">
            <PlainItem>
              <LogOut className="h-full w-full text-neutral-300" />
            </PlainItem>
          </button>
        </form>
      </div>
    </div>
  );
}
