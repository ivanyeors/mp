"use client";

import { createContext, useContext, useMemo, useState } from "react";
import { Heading, List, MousePointerClick, Tag, Type } from "lucide-react";

import { BlockEditor, BlockEditorRoot } from "@/components/block-editor/block-editor";
import { PresetPicker } from "@/components/block-editor/preset-picker";
import type { BlockCatalogue, BlockFormProps, BlockKind } from "@/components/block-editor/types";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DEFAULT_LOCALE, type Locale } from "@/lib/i18n/locales";
import {
  ELEMENT_LABELS,
  ELEMENT_LIMITS,
  newElement,
  type ButtonElement,
  type ButtonStyle,
  type ElementKind,
  type ElementSlot,
  type SectionElement,
  type Words,
} from "@/lib/page-builder/elements";
import { isAllowedLinkUrl } from "@/lib/page-builder/link-rules";
import { readLocalisedValue, writeLocalisedValue } from "@/lib/page-builder/locale";

const EditingLocale = createContext<Locale>(DEFAULT_LOCALE);

const LOCALE_NAMES: Record<Locale, string> = { "en-US": "English", "zh-CN": "Chinese" };

const LINK_SUGGESTIONS = [
  { value: "/shop", label: "Shop" },
  { value: "/mp-config", label: "Customise an Mpillow" },
  { value: "/mbolster-config", label: "Customise an Mbolster" },
  { value: "/appointments", label: "Book an appointment" },
  { value: "/explore", label: "Explore" },
  { value: "/faq", label: "FAQ" },
];

const BUTTON_STYLE_OPTIONS: ReadonlyArray<{ value: ButtonStyle; label: string }> = [
  { value: "primary", label: "Primary" },
  { value: "secondary", label: "Secondary" },
  { value: "link", label: "Text link" },
];

function newId(): string {
  return crypto.randomUUID();
}

function WordsField({
  id,
  label,
  stored,
  onChange,
  limit,
  rows,
  hint,
  error,
}: {
  id: string;
  label: string;
  stored: Words | undefined;
  onChange: (next: Words | undefined) => void;
  limit: number;
  rows?: number;
  hint?: string;
  error?: string;
}) {
  const locale = useContext(EditingLocale);
  const value = readLocalisedValue(stored, locale);
  const english = readLocalisedValue(stored, DEFAULT_LOCALE);
  const untranslated = locale !== DEFAULT_LOCALE && value.trim() === "" && english.trim() !== "";
  const write = (text: string) => onChange(writeLocalisedValue(stored, locale, text) as Words | undefined);
  const describedBy = error ? `${id}-error` : `${id}-note`;

  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2">
        <Label htmlFor={id} className="text-xs">
          {label}
        </Label>
        <span
          className={`text-xs tabular-nums ${value.length > limit ? "font-medium text-destructive" : "text-muted-foreground"}`}
        >
          {value.length}/{limit}
        </span>
      </div>
      {rows ? (
        <Textarea
          id={id}
          value={value}
          rows={rows}
          placeholder={untranslated ? english : undefined}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
          onChange={(e) => write(e.target.value)}
        />
      ) : (
        <Input
          id={id}
          value={value}
          placeholder={untranslated ? english : undefined}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
          onChange={(e) => write(e.target.value)}
        />
      )}
      {error ? (
        <p id={`${id}-error`} className="text-xs text-destructive">
          {error}
        </p>
      ) : (
        <p id={`${id}-note`} className="text-xs text-muted-foreground">
          {untranslated
            ? `No ${LOCALE_NAMES[locale]} yet, so the ${LOCALE_NAMES[locale]} page leaves this out.`
            : (hint ?? "")}
        </p>
      )}
    </div>
  );
}

type Of<K extends ElementKind> = Extract<SectionElement, { type: K }>;
type WordsKind = Exclude<ElementKind, "button">;

function wordsKind<K extends WordsKind>(
  kind: K,
  description: string,
  icon: BlockKind<Of<K>>["icon"],
  rows?: number,
  hint?: string,
): BlockKind<Of<K>> {
  function WordsForm({ block, onChange, errors, idPrefix }: BlockFormProps<Of<K>>) {
    const element = block as Of<WordsKind>;
    return (
      <WordsField
        id={`${idPrefix}-text`}
        label={ELEMENT_LABELS[kind]}
        stored={element.text}
        limit={ELEMENT_LIMITS[kind]}
        rows={rows}
        hint={hint}
        error={errors.text}
        onChange={(text) => onChange({ ...element, text } as Of<K>, `${element.id}:text`)}
      />
    );
  }
  return {
    label: ELEMENT_LABELS[kind],
    description,
    icon,
    create: () => newElement(kind, newId()) as Of<K>,
    Form: WordsForm,
  };
}

function ButtonForm({ block, onChange, errors, idPrefix }: BlockFormProps<ButtonElement>) {
  const url = block.url ?? "";
  const urlError = errors.url ?? (url.trim() !== "" && !isAllowedLinkUrl(url) ? "Start the link with / or https://." : undefined);
  const listId = `${idPrefix}-pages`;

  return (
    <div className="space-y-3">
      <WordsField
        id={`${idPrefix}-label`}
        label="Label"
        stored={block.label}
        limit={ELEMENT_LIMITS.buttonLabel}
        error={errors.label}
        onChange={(label) => onChange({ ...block, label }, `${block.id}:label`)}
      />
      <div className="space-y-1">
        <Label htmlFor={`${idPrefix}-url`} className="text-xs">
          Link
        </Label>
        <Input
          id={`${idPrefix}-url`}
          value={url}
          list={listId}
          placeholder="/shop or https://…"
          aria-invalid={Boolean(urlError)}
          aria-describedby={`${idPrefix}-url-note`}
          onChange={(e) => onChange({ ...block, url: e.target.value }, `${block.id}:url`)}
        />
        <datalist id={listId}>
          {LINK_SUGGESTIONS.map((page) => (
            <option key={page.value} value={page.value}>
              {page.label}
            </option>
          ))}
        </datalist>
        <p id={`${idPrefix}-url-note`} className={`text-xs ${urlError ? "text-destructive" : "text-muted-foreground"}`}>
          {urlError ?? "A page on this site, such as /shop, or a full https:// address (opens in a new tab)."}
        </p>
      </div>
      <PresetPicker
        label="Style"
        value={block.style ?? "primary"}
        options={BUTTON_STYLE_OPTIONS}
        onChange={(style) => onChange({ ...block, style })}
      />
    </div>
  );
}

const KINDS: { [K in ElementKind]: BlockKind<Of<K>> } = {
  eyebrow: wordsKind("eyebrow", "A short line above the heading", Tag),
  heading: wordsKind("heading", "The section's title. A second one is a smaller sub-heading", Heading),
  text: wordsKind("text", "A paragraph. A new line starts a new line on the page", Type, 4),
  list: wordsKind("list", "Short points, one per line", List, 4, `One bullet per line, up to ${ELEMENT_LIMITS.listLines}.`),
  button: {
    label: ELEMENT_LABELS.button,
    description: "A link styled as a button. Buttons in a row sit side by side",
    icon: MousePointerClick,
    create: () => newElement("button", newId()) as ButtonElement,
    Form: ButtonForm,
  },
};

interface ElementsEditorProps {
  slot: ElementSlot;
  elements: SectionElement[];
  locale: Locale;
  errors: Record<string, string>;
  onChange: (next: SectionElement[]) => void;
  readOnly?: boolean;
}

export function ElementsEditor({ slot, elements, locale, errors, onChange, readOnly = false }: ElementsEditorProps) {
  const [selected, setSelected] = useState<string | null>(null);
  const catalogue = useMemo(
    () => Object.fromEntries(slot.kinds.map((kind) => [kind, KINDS[kind]])) as unknown as BlockCatalogue<SectionElement>,
    [slot],
  );
  const known = elements.filter((el) => slot.kinds.includes(el.type));
  const onlyButtons = slot.kinds.length === 1 && slot.kinds[0] === "button";

  return (
    <div className="space-y-2" data-elements-editor="">
      <div>
        <Label className="text-sm font-medium">{slot.label}</Label>
        <p className="text-xs text-muted-foreground">{readOnly ? slot.hint : `${slot.hint} Drag to reorder.`}</p>
      </div>
      <EditingLocale.Provider value={locale}>
        <BlockEditorRoot
          blocks={known}
          catalogue={catalogue}
          onChange={(next) => onChange(next)}
          selected={selected}
          onSelect={setSelected}
          max={slot.max}
          newId={newId}
          modalMenus={false}
          readOnly={readOnly}
        >
          <BlockEditor
            label={slot.label}
            empty={onlyButtons ? "No buttons yet." : "Nothing here yet. Add a heading, some text or a button."}
            errors={errors}
            errorPath="elements"
            addLabel={onlyButtons ? "Add button" : "Add element"}
          />
        </BlockEditorRoot>
      </EditingLocale.Provider>
    </div>
  );
}
