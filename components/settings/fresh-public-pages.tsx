"use client";

import { useRefreshOnLeavingAdmin } from "@/hooks/use-refresh-on-leaving-admin";

export function FreshPublicPages() {
  useRefreshOnLeavingAdmin();
  return null;
}
