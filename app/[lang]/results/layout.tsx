import type { Metadata } from "next";
import { AccountSidebarNav } from "@/components/account/account-sidebar-nav";
import { getAuthUser } from "@/lib/auth/user";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function ResultsLayout({ children }: { children: React.ReactNode }) {
  const user = await getAuthUser();
  if (!user) return children;
  return <AccountSidebarNav>{children}</AccountSidebarNav>;
}
