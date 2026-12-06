import { describe, expect, it } from "vitest";
import { buildSettingsBreadcrumbs } from "@/components/settings/settings-breadcrumbs";
import { NAV_GROUPS } from "@/components/settings/settings-sidebar-nav";
import { permissionForHref } from "@/lib/auth/permissions";
import { agentPath } from "./format";

describe("an agent's own page", () => {
  it("lives under the Agents page, one path per agent", () => {
    expect(agentPath("ops")).toBe("/settings/company/agents/ops");
    expect(agentPath("fin", "1AbC")).toBe("/settings/company/agents/fin?file=1AbC");
  });

  it("reads Admin Panel › Agents › the agent's name, with Agents a link back", () => {
    expect(buildSettingsBreadcrumbs(agentPath("ops"), NAV_GROUPS, "Operations & Logistics")).toEqual([
      { label: "Admin Panel", href: "/settings" },
      { label: "Agents", href: "/settings/company/agents" },
      { label: "Operations & Logistics" },
    ]);
  });

  it("needs the same permission as the Agents page", () => {
    expect(permissionForHref(agentPath("ops"))).toBe("company");
  });
});
