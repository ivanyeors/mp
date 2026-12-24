"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { isAdminPanelDockPath } from "@/lib/auth/dock-chrome";
import { stripLocale } from "@/lib/i18n/routing";
import { persistently } from "@/lib/persistent-load";

const AdminPanelDock = dynamic(
  persistently(() => import("@/components/ui/app-dock-admin").then((m) => m.AdminPanelDock)),
  { ssr: false },
);

/**
 * The Admin Panel's dock for the pages that stand in for one of its pages (404,
 * error) outside its layout. Every public page has those pages' code too, so
 * the dock's own code comes only when one of them is on an Admin Panel path.
 */
export function LateAdminPanelDock() {
  return isAdminPanelDockPath(stripLocale(usePathname() ?? "/")) ? <AdminPanelDock /> : null;
}
