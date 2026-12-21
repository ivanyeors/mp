import { describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("../actions", () => ({
  archiveCampaignAction: vi.fn(),
  changeKeepSending: vi.fn(),
  checkCampaignReadiness: vi.fn(),
  completeCampaignAction: vi.fn(),
  duplicateCampaign: vi.fn(),
  planCampaignWave: vi.fn(),
  previewCampaign: vi.fn(() => new Promise(() => undefined)),
  saveCampaign: vi.fn(),
  sendCampaignBatchAction: vi.fn(),
  sendCampaignTestAction: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/en-sg/settings/campaigns/x",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/components/ui/dropdown-menu", () => ({
  DropdownMenu: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  DropdownMenuTrigger: ({ children }: { children: ReactNode }) => <>{children}</>,
  DropdownMenuContent: ({ children }: { children: ReactNode }) => <div data-more-menu>{children}</div>,
  DropdownMenuItem: ({ children }: { children: ReactNode }) => <button type="button" data-menu-item>{children}</button>,
}));

const { CampaignEditor } = await import("../campaign-editor");
const { FIRST_CAMPAIGN_DRAFT } = await import("@/lib/email-campaigns/rules");

const STATS = { handed: 50, bounced: 1, complained: 0, failed: 0, pending: 0, waves: 1, firstSentAt: null, lastSentAt: null, linkClicks: 4, clicked: 7, clicks: 9, unsubscribed: 2, bought: 3, boughtAfterClick: 1, boughtTotal: 640, counting: 50, heldOut: 0 };
const WAVES = [{ template: "campaign:x", wave: "w1", handed: 50, bounced: 1, complained: 0, failed: 0, pending: 0, lastSentAt: "2026-10-20T02:00:00.000Z" }];
const base = { ...FIRST_CAMPAIGN_DRAFT, id: "5a1d3c2e-7b4f-4e6a-9c8d-0f1e2d3c4b5a", createdAt: "2026-10-21T00:00:00Z", updatedAt: "2026-10-21T00:00:00Z", archivedAt: null, createdBy: null };
const DRAFT = { ...base, lockedAt: null };
const STARTED = { ...base, lockedAt: "2026-10-21T01:00:00Z" };

const render = (campaign: typeof DRAFT | typeof STARTED, can: { canEdit: boolean; canSend: boolean }) =>
  renderToStaticMarkup(
    <CampaignEditor
      {...can}
      campaign={campaign}
      draft={campaign}
      stats={campaign.lockedAt ? STATS : null}
      waves={campaign.lockedAt ? WAVES : []}
      segments={[]}
      staffEmail="owner@mpillow.com"
    />,
  );
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
const button = (html: string, label: string) => new RegExp(`<button[^>]*>(?:(?!</button>).)*${label}`, "s").test(html);

const menu = (html: string) => {
  const more = html.slice(html.indexOf('aria-label="More: duplicate or archive"'));
  const items = more.slice(more.indexOf("<div data-more-menu"), more.indexOf("</div>"));
  return [...items.matchAll(/<button type="button" data-menu-item="true">([\s\S]*?)<\/button>/g)].map((m) => text(m[1]).trim());
};

const SEND = ["Check who it goes to", "Complete campaign"];
const EDIT = ["Send test", "Duplicate to change it"];

describe("the Campaign editor by role", () => {
  it("offers a started campaign's Send controls to campaigns-send", () => {
    const html = render(STARTED, { canEdit: true, canSend: true });
    expect(menu(html)).toEqual(["Duplicate", "Archive"]);
    for (const label of [...SEND, ...EDIT]) expect(button(html, label), label).toBe(true);
    expect(html).toContain('id="keep-cap"');
  });

  it("gives Edit without Send the test and Duplicate, and no Send button, Complete, Archive or Keep sending controls", () => {
    const html = render(STARTED, { canEdit: true, canSend: false });
    expect(menu(html)).toEqual(["Duplicate"]);
    for (const label of EDIT) expect(button(html, label), label).toBe(true);
    for (const label of SEND) expect(button(html, label), label).toBe(false);
    expect(html).not.toContain('id="keep-cap"');
    expect(button(html, "Keep sending")).toBe(false);
    expect(text(html)).toContain("Waves");
  });

  it("lets Edit without Send save and archive a draft, with no Send button", () => {
    const html = render(DRAFT, { canEdit: true, canSend: false });
    expect(menu(html)).toEqual(["Duplicate", "Archive"]);
    expect(button(html, "Save changes")).toBe(true);
    expect(button(html, "Clear all")).toBe(true);
    expect(html).toContain('aria-label="Undo"');
    expect(button(html, "Check who it goes to")).toBe(false);
  });

  it("shows View-only a draft read-only: no Save, Clear all, Undo, test, Duplicate or Archive, and the name fixed", () => {
    const html = render(DRAFT, { canEdit: false, canSend: false });
    expect(button(html, "Save changes")).toBe(false);
    expect(button(html, "Clear all")).toBe(false);
    expect(html).not.toContain('aria-label="Undo"');
    expect(html).not.toContain('aria-label="More: duplicate or archive"');
    expect(button(html, "Send test")).toBe(false);
    expect(button(html, "Check who it goes to")).toBe(false);
    expect(/<input[^>]*id="c-name"[^>]*readonly/i.test(html) || /<input[^>]*readonly[^>]*id="c-name"/i.test(html)).toBe(true);
    expect(text(html)).toContain(FIRST_CAMPAIGN_DRAFT.subject.slice(0, 12));
  });

  it("shows View-only a started campaign's waves and nothing that sends", () => {
    const html = render(STARTED, { canEdit: false, canSend: false });
    for (const label of [...SEND, ...EDIT]) expect(button(html, label), label).toBe(false);
    expect(html).not.toContain('id="keep-cap"');
    expect(text(html)).toContain("Waves");
  });
});
