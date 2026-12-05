export type TelegramTextLink = { type: "text_link"; offset: number; length: number; url: string };

export type TelegramText = { text: string; entities?: TelegramTextLink[] };

export type TelegramMessage = string | TelegramText;

function toText(message: TelegramMessage): TelegramText {
  return typeof message === "string" ? { text: message } : message;
}

function hiddenLinkAllowed(url: string): boolean {
  try {
    const { protocol, hostname } = new URL(url);
    return protocol === "https:" && hostname.includes(".");
  } catch {
    return false;
  }
}

export function telegramLink(label: string, url: string): TelegramText {
  if (!hiddenLinkAllowed(url)) return { text: `${label}: ${url}` };
  return { text: label, entities: [{ type: "text_link", offset: 0, length: label.length, url }] };
}

export function joinTelegram(parts: TelegramMessage[], separator = "\n"): TelegramText {
  let text = "";
  const entities: TelegramTextLink[] = [];
  parts.forEach((part, i) => {
    if (i > 0) text += separator;
    const piece = toText(part);
    for (const e of piece.entities ?? []) entities.push({ ...e, offset: e.offset + text.length });
    text += piece.text;
  });
  return entities.length ? { text, entities } : { text };
}

export function clipTelegram(message: TelegramMessage, max: number, ellipsis = ""): TelegramText {
  const { text, entities } = toText(message);
  if (text.length <= max) return toText(message);
  let cut = Math.max(0, max - ellipsis.length);
  if (/[\uD800-\uDBFF]/.test(text[cut - 1] ?? "")) cut -= 1;
  const kept = text.slice(0, cut).trimEnd();
  const links = (entities ?? [])
    .map((e) => ({ ...e, length: Math.min(e.length, kept.length - e.offset) }))
    .filter((e) => e.length > 0);
  return links.length ? { text: `${kept}${ellipsis}`, entities: links } : { text: `${kept}${ellipsis}` };
}

export function telegramMessageFields(message: TelegramMessage): { text: string; entities?: TelegramTextLink[] } {
  const { text, entities } = toText(message);
  return entities?.length ? { text, entities } : { text };
}

export function telegramCaptionFields(
  message: TelegramMessage,
): { caption: string; caption_entities?: TelegramTextLink[] } {
  const { text, entities } = toText(message);
  return entities?.length ? { caption: text, caption_entities: entities } : { caption: text };
}

export const NO_LINK_PREVIEW = { link_preview_options: { is_disabled: true } } as const;
