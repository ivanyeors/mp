"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, LogOut, Menu } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";

import { Dock, DockIcon, DockItem, DockLabel } from "@/components/ui/shadcn-io/dock";
import { DockFrame } from "@/components/ui/app-dock-frame";
import { toolsFor, useDockTools } from "@/components/ui/app-dock-actions";
import { useIsMobile } from "@/hooks/use-mobile";
import { openAdminPanelMenu } from "@/lib/auth/admin-panel-menu";
import { isAdminPanelDockPath } from "@/lib/auth/dock-chrome";
import { getLocaleOrDefault, stripLocale, withLocale } from "@/lib/i18n/routing";

// Page tools grow in from zero width, so the pill itself stretches/shrinks and its
// neighbours glide. marginLeft cancels the Dock's gap-4 while collapsed; no
// overflow clipping, so hover labels stay visible (scale keeps the icon inside).
const dockToolMotion = {
  initial: { width: 0, marginLeft: -16, opacity: 0, scale: 0.5 },
  animate: { width: "auto", marginLeft: 0, opacity: 1, scale: 1 },
  exit: { width: 0, marginLeft: -16, opacity: 0, scale: 0.5 },
  transition: { type: "spring", stiffness: 380, damping: 32, mass: 0.8 },
} as const;

// Issue #59: give each dock item a ≥44px tap target on mobile via the wrapper.
// DockLabel + magnify stay desktop-only enhancements (mouse-hover, unchanged).
const dockTouchWrapClassName =
  "flex flex-col items-center max-md:min-h-11 max-md:min-w-11 max-md:justify-center";

// The Admin Panel's icon dock. Its layout mounts it, so the public site does not
// download the animation library for it.
export function AdminPanelDock() {
  const pathname = usePathname() ?? "/";
  const basePathname = stripLocale(pathname);
  if (!isAdminPanelDockPath(basePathname)) return null;
  return (
    <DockFrame>
      <AdminDock basePathname={basePathname} homeHref={withLocale("/", getLocaleOrDefault(pathname))} />
    </DockFrame>
  );
}

function AdminDock({ basePathname, homeHref }: { basePathname: string; homeHref: string }) {
  const isMobile = useIsMobile();
  const pageActions = toolsFor(useDockTools(), basePathname);
  const toolTransition = useReducedMotion() ? { duration: 0 } : dockToolMotion.transition;
  const signOutAction = `/auth/signout?next=${encodeURIComponent(homeHref)}`;

  return (
    <Dock className="items-end pb-3">
        <Link href={homeHref} className={dockTouchWrapClassName}>
          <DockItem
            className="aspect-square rounded-full bg-neutral-800/50 backdrop-blur-sm"
            isActive={false}
          >
            <DockLabel>Home</DockLabel>
            <DockIcon>
              <Home className="h-full w-full text-neutral-300" />
            </DockIcon>
          </DockItem>
        </Link>
        {isMobile && (
          <button
            type="button"
            onClick={() => openAdminPanelMenu()}
            aria-label="Open Admin Panel menu"
            className={`border-none bg-transparent p-0 ${dockTouchWrapClassName}`}
          >
            <DockItem className="aspect-square rounded-full bg-neutral-800/50 backdrop-blur-sm">
              <DockLabel>Menu</DockLabel>
              <DockIcon>
                <Menu className="h-full w-full text-neutral-300" />
              </DockIcon>
            </DockItem>
          </button>
        )}
        {/* Page tools (e.g. Rules Engine Add / Node / Simulate), fenced by dividers */}
        <AnimatePresence initial={false}>
          {pageActions.length > 0 ? (
            <motion.div
              key="tools-start"
              {...dockToolMotion}
              transition={toolTransition}
              aria-hidden
              className="h-7 w-px shrink-0 self-center bg-white/20"
            />
          ) : null}
          {pageActions.map((action) => {
            const Icon = action.icon;
            return (
              <motion.div key={action.id} {...dockToolMotion}
              transition={toolTransition} className="flex shrink-0 justify-center">
                <button
                  type="button"
                  onClick={action.onClick}
                  disabled={action.disabled}
                  aria-label={action.title}
                  aria-pressed={action.active}
                  className={`relative border-none bg-transparent p-0 disabled:opacity-40 ${dockTouchWrapClassName}`}
                >
                  <DockItem
                    className="aspect-square rounded-full bg-neutral-800/50 backdrop-blur-sm"
                    isActive={action.active}
                  >
                    <DockLabel>{action.title}</DockLabel>
                    <DockIcon>
                      <Icon className={`h-full w-full ${action.active ? "text-white" : "text-neutral-300"}`} />
                    </DockIcon>
                  </DockItem>
                  {/* Outside DockItem: it clones its direct children with motion props */}
              {action.badge ? (
                    <span aria-hidden className="absolute right-0 top-0 size-2.5 rounded-full bg-amber-400 ring-2 ring-blue-950" />
                  ) : null}
                </button>
              </motion.div>
            );
          })}
          {pageActions.length > 0 ? (
            <motion.div
              key="tools-end"
              {...dockToolMotion}
              transition={toolTransition}
              aria-hidden
              className="h-7 w-px shrink-0 self-center bg-white/20"
            />
          ) : null}
        </AnimatePresence>
        <form action={signOutAction} method="post">
          <button type="submit" className={`border-none bg-transparent p-0 ${dockTouchWrapClassName}`} aria-label="Sign out">
            <DockItem className="aspect-square rounded-full bg-neutral-800/50 backdrop-blur-sm">
              <DockLabel>Sign out</DockLabel>
              <DockIcon>
                <LogOut className="h-full w-full text-neutral-300" />
              </DockIcon>
            </DockItem>
          </button>
        </form>
    </Dock>
  );
}
