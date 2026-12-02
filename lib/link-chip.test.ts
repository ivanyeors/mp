import { describe, expect, it } from "vitest";
import { isChipLink, linkChip } from "./link-chip";

describe("linkChip", () => {
  it("names a bare link by where it goes, not by its address", () => {
    expect(linkChip("https://mail.google.com/mail/?authuser=a@b.c#all?compose=thread-f:1+msg-a:r2", "https://mail.google.com/mail/?authuser=a@b.c#all?compose=thread-f:1+msg-a:r2")).toEqual({ kind: "gmail", label: "Gmail draft" });
    expect(linkChip("https://mail.google.com/mail/u/0/#inbox/abc", "")).toEqual({ kind: "gmail", label: "Gmail" });
    expect(linkChip("https://docs.google.com/document/d/abc/edit", "https://docs.google.com/document/d/abc/edit")).toEqual({ kind: "doc", label: "Google Doc" });
    expect(linkChip("https://docs.google.com/spreadsheets/d/abc/edit", "docs.google.com")).toEqual({ kind: "sheet", label: "docs.google.com" });
    expect(linkChip("https://docs.google.com/spreadsheets/d/abc/edit", "www.docs.google.com/spreadsheets")).toEqual({ kind: "sheet", label: "Google Sheet" });
    expect(linkChip("https://drive.google.com/file/d/abc/view", "https://drive.google.com/file/d/abc/view")).toEqual({ kind: "drive", label: "Drive file" });
    expect(linkChip("https://drive.google.com/drive/folders/abc", "")).toEqual({ kind: "drive", label: "Drive folder" });
    expect(linkChip("https://www.timeout.com/singapore/news/cats-110525", "https://www.timeout.com/singapore/news/cats-110525")).toEqual({ kind: "web", label: "timeout.com" });
  });

  it("keeps the words an agent gave a link", () => {
    expect(linkChip("https://drive.google.com/file/d/abc/view", "mofusand brief")).toEqual({ kind: "drive", label: "mofusand brief" });
    expect(linkChip("https://example.com/q", "Ops report 30 Nov")).toEqual({ kind: "web", label: "Ops report 30 Nov" });
  });

  it("shows an email address as itself", () => {
    expect(linkChip("mailto:sales@example.com", "sales@example.com")).toEqual({ kind: "email", label: "sales@example.com" });
    expect(linkChip("mailto:sales@example.com?subject=Hi", "mailto:sales@example.com?subject=Hi")).toEqual({ kind: "email", label: "sales@example.com" });
    expect(linkChip("mailto:first%20last@example.com", "")).toEqual({ kind: "email", label: "first last@example.com" });
  });

  it("shows a badly escaped address as written instead of throwing", () => {
    expect(linkChip("mailto:50%off@example.com", "")).toEqual({ kind: "email", label: "50%off@example.com" });
    expect(linkChip("mailto:a%zz@example.com", "mailto:a%zz@example.com")).toEqual({ kind: "email", label: "a%zz@example.com" });
    expect(linkChip("https://exa mple.com/%zz", "")).toEqual({ kind: "web", label: "https://exa mple.com/%zz" });
  });

  it("only turns web and email links into chips", () => {
    expect(isChipLink("https://example.com")).toBe(true);
    expect(isChipLink("mailto:a@b.c")).toBe(true);
    expect(isChipLink("?agent=crm#agent")).toBe(false);
    expect(isChipLink("/settings/orders")).toBe(false);
    expect(isChipLink(undefined)).toBe(false);
  });
});
