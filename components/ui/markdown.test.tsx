import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";

vi.mock("@/components/ui/mermaid", () => ({
  Mermaid: ({ chart }: { chart: string }) => <div data-mermaid="">{chart}</div>,
}));

const { Markdown } = await import("./markdown");

const html = (md: string) => renderToString(<Markdown>{md}</Markdown>).replaceAll("<!-- -->", "");

const { LinkChip } = await import("./link-chip");

describe("LinkChip", () => {
  it("links web and email addresses, and shows anything else as plain text", () => {
    expect(renderToString(<LinkChip href="https://mail.google.com/mail/#drafts" />)).toMatch(/<a href="https:\/\/mail.google.com\/mail\/#drafts"/);
    const script = renderToString(<LinkChip href="javascript:alert(1)//mail.google.com" label="Review" />);
    expect(script).not.toContain("<a");
    expect(script).not.toContain("href");
    expect(script).toContain("Review");
  });
});

describe("Markdown", () => {
  it("draws GitHub tables and task lists", () => {
    const out = html("| KPI | Now |\n|---|---|\n| Orders | 12 |\n\n- [x] done\n");
    expect(out).toContain("<table");
    expect(out).toMatch(/<th[^>]*>KPI<\/th>/);
    expect(out).toMatch(/<td[^>]*>12<\/td>/);
    expect(out).toContain('type="checkbox"');
  });

  it("hands a mermaid block to the diagram component instead of a code block", () => {
    const out = html("```mermaid\nflowchart LR\n  A --> B\n```\n");
    expect(out).toContain("data-mermaid");
    expect(out).toContain("flowchart LR");
    expect(out).not.toContain("<pre");
  });

  it("shows agents' <placeholders> and raw HTML as text, never as markup", () => {
    const out = html('Filed as <date>_crm_weekly.md\n\n<script>alert(1)</script>\n\n<img src=x onerror="alert(1)">\n');
    expect(out).toContain("&lt;date&gt;_crm_weekly.md");
    expect(out).not.toContain("<script");
    expect(out).not.toContain("<img");
  });

  it("drops javascript: links and opens web links in a new tab", () => {
    const out = html("[bad](javascript:alert(1)) and [drive](https://drive.google.com/x)\n");
    expect(out).not.toContain("javascript:");
    expect(out).toMatch(/<a href="https:\/\/drive.google.com\/x"[^>]* target="_blank" rel="noopener noreferrer"/);
  });

  it("turns web and email links into short chips when asked, and leaves in-app links as they are", () => {
    const chips = renderToString(
      <Markdown links="chips">{"See https://docs.google.com/document/d/abc/edit and [the brief](https://drive.google.com/file/d/x/view), or [open CRM](?agent=crm).\n"}</Markdown>,
    ).replaceAll("<!-- -->", "");
    expect(chips).toMatch(/<a href="https:\/\/docs.google.com\/document\/d\/abc\/edit"[^>]*>.*?<span[^>]*>Google Doc<\/span><\/a>/);
    expect(chips).not.toContain(">https://docs.google.com/document/d/abc/edit<");
    expect(chips).toMatch(/<span[^>]*>the brief<\/span>/);
    expect(chips).toMatch(/<a href="\?agent=crm"[^>]*>open CRM<\/a>/);
    expect(html("See https://docs.google.com/document/d/abc/edit\n")).toContain(">https://docs.google.com/document/d/abc/edit<");
  });
});
