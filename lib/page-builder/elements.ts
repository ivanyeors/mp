import { DEFAULT_LOCALE, SUPPORTED_LOCALES, type Locale } from "@/lib/i18n/locales";
import { getMessages } from "@/lib/i18n/messages";
import { isAllowedLinkUrl } from "@/lib/page-builder/link-rules";
import { isLocaleMap, readLocalisedValue } from "@/lib/page-builder/locale";

export const ELEMENT_KINDS = ["eyebrow", "heading", "text", "list", "button"] as const;
export type ElementKind = (typeof ELEMENT_KINDS)[number];

export const BUTTON_STYLES = ["primary", "secondary", "link"] as const;
export type ButtonStyle = (typeof BUTTON_STYLES)[number];

export type Words = string | Partial<Record<Locale, string>>;

interface ElementBase<T extends ElementKind> {
  id: string;
  type: T;
}

export interface EyebrowElement extends ElementBase<"eyebrow"> {
  text?: Words;
}
export interface HeadingElement extends ElementBase<"heading"> {
  text?: Words;
}
export interface TextElement extends ElementBase<"text"> {
  text?: Words;
}
export interface ListElement extends ElementBase<"list"> {
  text?: Words;
}
export interface ButtonElement extends ElementBase<"button"> {
  label?: Words;
  url?: string;
  style?: ButtonStyle;
}

export type SectionElement = EyebrowElement | HeadingElement | TextElement | ListElement | ButtonElement;

export const ELEMENT_LABELS: Record<ElementKind, string> = {
  eyebrow: "Eyebrow",
  heading: "Heading",
  text: "Text",
  list: "Bullet list",
  button: "Button",
};

export const ELEMENT_LIMITS = {
  eyebrow: 60,
  heading: 120,
  text: 600,
  list: 600,
  listLines: 8,
  buttonLabel: 40,
  url: 500,
  buttons: 3,
} as const;

type Content = Record<string, unknown>;

export interface ElementSlot {
  label: string;
  hint: string;
  kinds: readonly ElementKind[];
  max: number;
  legacyKeys?: readonly string[];
  seed?: (content: Content) => SectionElement[];
}

function hasWords(value: unknown): value is Words {
  if (typeof value === "string") return value.trim() !== "";
  return isLocaleMap(value) && Object.values(value).some((v) => typeof v === "string" && v.trim() !== "");
}

function seedWords(id: string, type: "heading" | "text", value: unknown): SectionElement[] {
  return hasWords(value) ? [{ id, type, text: value }] : [];
}

function seedShopCta(content: Content): SectionElement[] {
  const label: Partial<Record<Locale, string>> = {};
  for (const locale of SUPPORTED_LOCALES) {
    label[locale] = readLocalisedValue(content.buttonLabel, locale).trim() || getMessages(locale).common.shopNow;
  }
  const url = typeof content.buttonUrl === "string" && content.buttonUrl.trim() !== "" ? content.buttonUrl : "/shop";
  return [
    ...seedWords("legacy-heading", "heading", content.title),
    ...seedWords("legacy-text", "text", content.subtitle),
    { id: "legacy-button", type: "button", label, url, style: "primary" },
  ];
}

function seedTitleDescription(content: Content): SectionElement[] {
  return [
    ...seedWords("legacy-heading", "heading", content.title),
    ...seedWords("legacy-text", "text", content.description),
  ];
}

export const ELEMENT_SLOTS: Readonly<Record<string, ElementSlot>> = {
  shop_cta: {
    label: "Elements",
    hint: "Shown over the background image, in this order.",
    kinds: ELEMENT_KINDS,
    max: 8,
    legacyKeys: ["title", "subtitle", "buttonLabel", "buttonUrl"],
    seed: seedShopCta,
  },
  custom_text_image: {
    label: "Elements",
    hint: "Shown beside the image, in this order.",
    kinds: ELEMENT_KINDS,
    max: 8,
    legacyKeys: ["title", "description"],
    seed: seedTitleDescription,
  },
  custom_rich_text: {
    label: "Buttons",
    hint: "Shown under the body.",
    kinds: ["button"],
    max: 3,
  },
  text_image: {
    label: "Extra buttons",
    hint: "Shown beside the section's own Learn more button.",
    kinds: ["button"],
    max: 2,
  },
};

export function elementSlot(sectionType: string): ElementSlot | null {
  return Object.hasOwn(ELEMENT_SLOTS, sectionType) ? ELEMENT_SLOTS[sectionType] : null;
}

export function sectionElements(sectionType: string, content: Content): SectionElement[] {
  const slot = elementSlot(sectionType);
  if (!slot) return [];
  if (Array.isArray(content.elements)) return content.elements as SectionElement[];
  return slot.seed ? slot.seed(content) : [];
}

export function withSectionElements(sectionType: string, content: Content | null | undefined): Content {
  const stored = content ?? {};
  const slot = elementSlot(sectionType);
  if (!slot?.seed || Array.isArray(stored.elements)) return stored;
  return { ...stored, elements: slot.seed(stored) };
}

export function writeSectionElements(sectionType: string, content: Content, elements: SectionElement[]): Content {
  const next: Content = { ...content, elements };
  for (const key of elementSlot(sectionType)?.legacyKeys ?? []) delete next[key];
  return next;
}

export function newElement(type: ElementKind, id: string): SectionElement {
  return type === "button" ? { id, type, url: "", style: "primary" } : { id, type };
}

export type RenderElement =
  | { id: string; type: "eyebrow" | "heading" | "text"; text: string }
  | { id: string; type: "list"; items: string[] }
  | { id: string; type: "button"; label: string; url: string; style: ButtonStyle };

function words(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function listItems(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.replace(/^\s*[-*•]\s*/, "").trim())
    .filter((line) => line !== "");
}

export function renderableElements(resolved: unknown): RenderElement[] {
  if (!Array.isArray(resolved)) return [];
  const out: RenderElement[] = [];
  resolved.forEach((raw, index) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return;
    const el = raw as Content;
    const id = typeof el.id === "string" && el.id !== "" ? el.id : `element-${index}`;
    if (el.type === "eyebrow" || el.type === "heading" || el.type === "text") {
      const text = words(el.text);
      if (text) out.push({ id, type: el.type, text });
      return;
    }
    if (el.type === "list") {
      const items = listItems(words(el.text)).slice(0, ELEMENT_LIMITS.listLines);
      if (items.length > 0) out.push({ id, type: "list", items });
      return;
    }
    if (el.type === "button") {
      const label = words(el.label);
      const url = words(el.url);
      if (!label || !url || !isAllowedLinkUrl(url)) return;
      const style = (BUTTON_STYLES as readonly unknown[]).includes(el.style) ? (el.style as ButtonStyle) : "primary";
      out.push({ id, type: "button", label, url, style });
    }
  });
  return out;
}

export function headingWords(elements: RenderElement[]): string | undefined {
  const heading = elements.find((el) => el.type === "heading");
  return heading && heading.type === "heading" ? heading.text : undefined;
}

export interface ElementIssue {
  index: number | null;
  field: string | null;
  message: string;
}

const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

function wordsByLocale(value: unknown): Array<[Locale, string]> | null {
  if (value === undefined || value === null) return [];
  if (typeof value === "string") return [[DEFAULT_LOCALE, value]];
  if (!isLocaleMap(value)) return null;
  const out: Array<[Locale, string]> = [];
  for (const [locale, text] of Object.entries(value)) {
    if (typeof text !== "string") return null;
    out.push([locale as Locale, text]);
  }
  return out;
}

function checkWords(
  issues: ElementIssue[],
  index: number,
  field: string,
  what: string,
  value: unknown,
  max: number,
): boolean {
  const byLocale = wordsByLocale(value);
  if (byLocale === null) {
    issues.push({ index, field, message: `${what} must be plain words.` });
    return false;
  }
  for (const [locale, text] of byLocale) {
    if (text.length > max) {
      issues.push({ index, field, message: `${what} is ${text.length} characters in ${locale}; keep it to ${max}.` });
    }
  }
  return byLocale.some(([, text]) => text.trim() !== "");
}

export function sectionElementIssues(sectionType: string, content: Content): ElementIssue[] {
  const stored = content.elements;
  if (stored === undefined) return [];

  const slot = elementSlot(sectionType);
  if (!slot) return [{ index: null, field: null, message: "This kind of section does not take elements." }];
  if (!Array.isArray(stored)) return [{ index: null, field: null, message: "Elements must be a list." }];

  const issues: ElementIssue[] = [];
  if (stored.length > slot.max) {
    issues.push({ index: null, field: null, message: `Keep it to ${slot.max} elements or fewer.` });
  }

  const seen = new Set<string>();
  let buttons = 0;

  stored.forEach((raw, index) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      issues.push({ index, field: null, message: `Element ${index + 1} is not an element.` });
      return;
    }
    const el = raw as Content;

    if (typeof el.id !== "string" || !ID_PATTERN.test(el.id) || seen.has(el.id)) {
      issues.push({ index, field: null, message: `Element ${index + 1} needs an id of its own.` });
    } else {
      seen.add(el.id);
    }

    if (typeof el.type !== "string" || !(ELEMENT_KINDS as readonly string[]).includes(el.type)) {
      issues.push({ index, field: null, message: `Element ${index + 1} is not a kind we have.` });
      return;
    }
    const kind = el.type as ElementKind;
    const what = `Element ${index + 1} (${ELEMENT_LABELS[kind]})`;
    if (!slot.kinds.includes(kind)) {
      issues.push({ index, field: null, message: `${what} cannot go in this section.` });
      return;
    }

    if (kind === "button") {
      buttons += 1;
      if (!checkWords(issues, index, "label", `${what} label`, el.label, ELEMENT_LIMITS.buttonLabel)) {
        issues.push({ index, field: "label", message: `${what}: give the button a label.` });
      }
      if (typeof el.url !== "string" || el.url.trim() === "") {
        issues.push({ index, field: "url", message: `${what}: add its link (a page such as /shop, or an https:// address).` });
      } else if (!isAllowedLinkUrl(el.url) || el.url.length > ELEMENT_LIMITS.url) {
        issues.push({ index, field: "url", message: `${what}: the link must start with / or https://.` });
      }
      if (el.style !== undefined && !(BUTTON_STYLES as readonly unknown[]).includes(el.style)) {
        issues.push({ index, field: "style", message: `${what}: pick Primary, Secondary or Text link.` });
      }
      return;
    }

    if (!checkWords(issues, index, "text", what, el.text, ELEMENT_LIMITS[kind])) {
      issues.push({ index, field: "text", message: `${what} has no words. Write some or remove it.` });
    }
    if (kind === "list") {
      for (const [locale, text] of wordsByLocale(el.text) ?? []) {
        if (listItems(text).length > ELEMENT_LIMITS.listLines) {
          issues.push({
            index,
            field: "text",
            message: `${what} has more than ${ELEMENT_LIMITS.listLines} bullets in ${locale}.`,
          });
        }
      }
    }
  });

  if (buttons > ELEMENT_LIMITS.buttons) {
    issues.push({ index: null, field: null, message: `Keep it to ${ELEMENT_LIMITS.buttons} buttons or fewer.` });
  }

  return issues;
}

export function sectionElementErrors(sectionType: string, content: Content): string[] {
  return sectionElementIssues(sectionType, content).map((issue) => issue.message);
}

export function elementFieldErrors(issues: ElementIssue[], path = "elements"): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of issues) {
    const key = issue.index === null ? path : `${path}.${issue.index}.${issue.field ?? "type"}`;
    out[key] ??= issue.message;
  }
  return out;
}
