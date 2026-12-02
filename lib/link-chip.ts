export type LinkKind = "gmail" | "doc" | "sheet" | "drive" | "email" | "web";
export type LinkChipInfo = { kind: LinkKind; label: string };

const looksLikeUrl = (text: string) => /^(https?:\/\/|www\.|mailto:)\S+$/i.test(text);

function mailAddress(href: string): string {
  const raw = href.slice("mailto:".length).split("?")[0];
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export function isChipLink(href: string | undefined): href is string {
  return Boolean(href && /^(https?:\/\/|mailto:)/i.test(href));
}

export function linkChip(href: string, text: string): LinkChipInfo {
  const shown = text.trim();
  const named = shown && !looksLikeUrl(shown) ? shown : null;
  if (/^mailto:/i.test(href)) return { kind: "email", label: named ?? mailAddress(href) };
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return { kind: "web", label: named ?? href };
  }
  const host = url.hostname.replace(/^www\./, "");
  if (host === "mail.google.com") return { kind: "gmail", label: named ?? (/compose|drafts/i.test(href) ? "Gmail draft" : "Gmail") };
  if (host === "docs.google.com") {
    if (url.pathname.startsWith("/spreadsheets")) return { kind: "sheet", label: named ?? "Google Sheet" };
    return { kind: "doc", label: named ?? (url.pathname.startsWith("/presentation") ? "Google Slides" : "Google Doc") };
  }
  if (host === "drive.google.com") return { kind: "drive", label: named ?? (url.pathname.includes("/folders/") ? "Drive folder" : "Drive file") };
  return { kind: "web", label: named ?? host };
}
