# A Landing section can carry a list of typed Section elements that Staff add, remove and reorder

Status: Accepted (owner request 2026-12-01). Lifts "the landing page has no block model, a section
is its smallest unit" (`CONTEXT.md`, **Landing section**) and the "no creating new section layouts
or per-element controls" scope line of `.claude/PRD-page-builder-redesign`, for the sections named
below.

## Context

A **Landing section** was a fixed form. The Shop CTA banner had one title, one subtitle and one
button, because its component rendered exactly those and the inspector was a hand-written case for
each section type. Staff could not add a second button, drop the button, or put a short line above
the title without a code change. The owner asked for sections whose inside parts (buttons first,
then other parts) can be added, removed and edited in the Page Builder.

The options weighed:

- **A freeform canvas or an embedded builder** (GrapesJS, Puck, Builder.io). Rejected for the
  reasons ADR 0036 and the Page Builder PRD give: sections are code-owned React components, and a
  canvas cannot keep them responsive, bilingual and on brand. A hosted builder would also put the
  page's content in someone else's format.
- **More fixed fields per section** ("button 2 label", "button 2 link"). Each new wish is a code
  change, and every section grows its own shape.
- **A typed element list inside a section**, the shape Email campaigns already use for
  **Email blocks** (ADR 0036). Staff choose what is there; code still owns how each kind looks.

## Decision

- **A section type may declare an element slot** (`ELEMENT_SLOTS` in
  `lib/page-builder/elements.ts`): which kinds of **Section element** it takes, how many, and
  where its component renders them. Staff add, remove, duplicate, reorder and edit the elements in
  that slot. A section type with no slot is unchanged.
- **The kinds are a list in code**: eyebrow, heading, text, bullet list and button. A button has a
  label, a link and one of three styles (primary, secondary, text link). Presets, not styles, as
  for Email blocks: no font, colour or size picker.
- **Stored in the section's `content`**, as `content.elements`, an ordered list of
  `{ id, type, ... }`. Words are locale maps like every other landing override, so drafts,
  **Publish**, **Publish snapshots**, the **Used / unused** scan and Replace everywhere all work
  with no schema change and no migration.
- **Slots in this first step**: the Shop CTA banner and the custom Text + Image section take every
  kind; the custom Rich Text section and the built-in text and image sections (Size Matters,
  Ambassadors) take extra buttons only, beside what they already show.
- **A section saved before this keeps rendering exactly as it did.** Where `content.elements` is
  absent, the section's old fixed fields are read as the equivalent elements (title as a heading,
  subtitle as text, the button with its old `/shop` and "Shop now" defaults), on the page and in
  the editor alike. The first save from the editor writes `elements` and drops the old keys. A
  screenshot comparison of an unedited banner is identical before and after.
- **An element with no words in the visitor's language is left out**, never shown in the other
  language, the rule the landing page already follows. The editor says so on the element.
- **One schema checks every write** (`sectionElementIssues`), on create and on update: known kinds
  only, kinds the slot takes, at most three buttons, length limits per language, and a link that
  starts with `/` or `https://`. The renderer applies the link rule again, so a bad stored value
  renders nothing rather than a `javascript:` link. An outside link opens in a new tab.
- **The editor is the shared block editor** (`components/block-editor/`), as ADR 0036 intended for
  the Page Builder. Its menus do not lock page scroll here (`modalMenus={false}`): on this page a
  locked document jumps, the menu lands under the pointer and the click adds the wrong element.

## Consequences

- Adding a kind is a code change in three places: the schema and limits, the renderer for each
  look (`section-elements.tsx`), and a form in `elements-editor.tsx`. Giving another section type a
  slot is one registry entry and one line in its component.
- A section's first heading is its `h2`; a later heading is an `h3`. Staff cannot produce two
  `h2`s in one section.
- Element copy is not run through the hero's banned-claims word check. That check matches the
  word "treat", which the live Christmas banner uses in its ordinary sense ("Treat your loved
  ones"), and custom sections were never claims-checked before. A claims check for custom copy
  needs a list that can tell the two apart and is separate work.
- Not done here, each its own step: an image element; elements in the hero and the other built-in
  sections; letting a section choose a layout (alignment, image side) from presets; the same slots
  for **Slide-in sections**, whose copy is stored per locale as a whole record (ADR 0046).
