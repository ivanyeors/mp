import { ArrowRight } from "lucide-react";

import type { ButtonStyle, RenderElement } from "@/lib/page-builder/elements";
import { SiteLink } from "@/components/ui/site-link";
import { cn } from "@/lib/utils";

export type ElementLook = "banner" | "column";

type RenderButton = Extract<RenderElement, { type: "button" }>;

interface LookClasses {
  eyebrow: string;
  heading: string;
  subheading: string;
  text: string;
  list: string;
  buttons: string;
  gap: string;
  gapAfterEyebrow: string;
  gapBeforeButtons: string;
  button: Record<ButtonStyle, string>;
}

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2";

const LOOKS: Record<ElementLook, LookClasses> = {
  banner: {
    eyebrow: "text-sm font-semibold uppercase tracking-widest text-white/80",
    heading: "text-3xl font-bold tracking-tight md:text-4xl lg:text-5xl",
    subheading: "text-xl font-semibold tracking-tight md:text-2xl",
    text: "mx-auto max-w-2xl whitespace-pre-line text-lg text-white/80 md:text-xl",
    list: "mx-auto w-fit max-w-2xl list-disc space-y-1.5 pl-5 text-left text-lg text-white/80 md:text-xl",
    buttons: "flex flex-wrap items-center justify-center gap-3",
    gap: "mt-4",
    gapAfterEyebrow: "mt-3",
    gapBeforeButtons: "mt-8",
    button: {
      primary: cn(
        "inline-flex h-12 items-center rounded-full bg-white px-8 text-base font-semibold text-black transition-colors hover:bg-white/90",
        FOCUS,
        "focus-visible:ring-white focus-visible:ring-offset-black",
      ),
      secondary: cn(
        "inline-flex h-12 items-center rounded-full border border-white/70 px-8 text-base font-semibold text-white transition-colors hover:bg-white/10",
        FOCUS,
        "focus-visible:ring-white focus-visible:ring-offset-black",
      ),
      link: cn(
        "inline-flex h-12 items-center gap-1.5 rounded-full px-2 text-base font-semibold text-white underline-offset-4 hover:underline",
        FOCUS,
        "focus-visible:ring-white focus-visible:ring-offset-black",
      ),
    },
  },
  column: {
    eyebrow: "text-sm font-medium text-muted-foreground",
    heading: "text-3xl font-semibold tracking-tight md:text-4xl",
    subheading: "text-xl font-semibold tracking-tight md:text-2xl",
    text: "whitespace-pre-line leading-relaxed text-muted-foreground",
    list: "list-disc space-y-1.5 pl-5 leading-relaxed text-muted-foreground",
    buttons: "flex flex-wrap items-center gap-3",
    gap: "mt-4",
    gapAfterEyebrow: "mt-2",
    gapBeforeButtons: "mt-6",
    button: {
      primary: cn(
        "inline-flex min-h-11 items-center justify-center rounded-button bg-primary px-6 py-3 text-base font-medium text-primary-foreground transition-colors hover:bg-primary/90",
        FOCUS,
        "focus-visible:ring-ring",
      ),
      secondary: cn(
        "inline-flex min-h-11 items-center justify-center rounded-button border bg-background px-6 py-3 text-base font-medium transition-colors hover:bg-accent hover:text-accent-foreground",
        FOCUS,
        "focus-visible:ring-ring",
      ),
      link: cn(
        "inline-flex min-h-11 items-center gap-1.5 rounded-button text-base font-medium text-primary underline-offset-4 hover:underline",
        FOCUS,
        "focus-visible:ring-ring",
      ),
    },
  },
};

function ElementButton({ button, look }: { button: RenderButton; look: ElementLook }) {
  const className = LOOKS[look].button[button.style];
  const body = (
    <>
      {button.label}
      {button.style === "link" ? <ArrowRight className="size-4" aria-hidden="true" /> : null}
    </>
  );
  if (button.url.startsWith("/")) {
    return (
      <SiteLink href={button.url} className={className} data-section-element="button">
        {body}
      </SiteLink>
    );
  }
  return (
    <a href={button.url} target="_blank" rel="noopener noreferrer" className={className} data-section-element="button">
      {body}
    </a>
  );
}

export function SectionElementButtons({ elements, look }: { elements: RenderElement[]; look: ElementLook }) {
  return (
    <>
      {elements.map((el) => (el.type === "button" ? <ElementButton key={el.id} button={el} look={look} /> : null))}
    </>
  );
}

type Group = { kind: "one"; element: Exclude<RenderElement, RenderButton> } | { kind: "buttons"; buttons: RenderButton[] };

function groupElements(elements: RenderElement[]): Group[] {
  const groups: Group[] = [];
  for (const element of elements) {
    const last = groups[groups.length - 1];
    if (element.type !== "button") groups.push({ kind: "one", element });
    else if (last?.kind === "buttons") last.buttons.push(element);
    else groups.push({ kind: "buttons", buttons: [element] });
  }
  return groups;
}

export function SectionElements({ elements, look }: { elements: RenderElement[]; look: ElementLook }) {
  const classes = LOOKS[look];
  const groups = groupElements(elements);
  const firstHeading = elements.find((el) => el.type === "heading")?.id;

  return (
    <>
      {groups.map((group, index) => {
        const before = groups[index - 1];
        const gap =
          index === 0
            ? ""
            : group.kind === "buttons"
              ? classes.gapBeforeButtons
              : before?.kind === "one" && before.element.type === "eyebrow"
                ? classes.gapAfterEyebrow
                : classes.gap;

        if (group.kind === "buttons") {
          return (
            <div key={group.buttons[0].id} className={cn(classes.buttons, gap)}>
              <SectionElementButtons elements={group.buttons} look={look} />
            </div>
          );
        }

        const el = group.element;
        if (el.type === "list") {
          return (
            <ul key={el.id} className={cn(classes.list, gap)} data-section-element="list">
              {el.items.map((item, i) => (
                <li key={`${i}:${item}`}>{item}</li>
              ))}
            </ul>
          );
        }
        if (el.type === "heading") {
          const Tag = el.id === firstHeading ? "h2" : "h3";
          return (
            <Tag
              key={el.id}
              className={cn(el.id === firstHeading ? classes.heading : classes.subheading, gap)}
              data-section-element="heading"
            >
              {el.text}
            </Tag>
          );
        }
        return (
          <p key={el.id} className={cn(el.type === "eyebrow" ? classes.eyebrow : classes.text, gap)} data-section-element={el.type}>
            {el.text}
          </p>
        );
      })}
    </>
  );
}
