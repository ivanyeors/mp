// Publish and Discard in the Page Builder: what publish_landing_draft,
// discard_landing_draft, publish_slide_in_draft and discard_slide_in_draft do
// to the rows (their migrations), without the history snapshot. With no history
// kept, restore_landing_snapshot is only its first step, dropping the draft.

const DRAFTS = { draft_content: "content", draft_position: "position", draft_visible: "visible" };

const clear = (row) => {
  for (const draft of Object.keys(DRAFTS)) row[draft] = null;
  if ("draft_deleted" in row) row.draft_deleted = null;
};

const publish = (rows) => {
  for (const row of rows) {
    for (const [draft, live] of Object.entries(DRAFTS)) row[live] = row[draft] ?? row[live];
    clear(row);
  }
  return "00000000-0000-4000-8000-0000005e0001";
};

const discard = (rows) => {
  rows.forEach(clear);
  return rows.length;
};

export default function pageBuilderPublish() {
  return {
    rpc: {
      publish_landing_draft: (_args, { tables }) => {
        tables.landing_sections = tables.landing_sections.filter((row) => row.draft_deleted !== true);
        return publish(tables.landing_sections);
      },
      discard_landing_draft: (_args, { tables }) => discard(tables.landing_sections),
      restore_landing_snapshot: (_args, { tables }) => discard(tables.landing_sections),
      publish_slide_in_draft: ({ p_page }, { tables }) => publish(tables.slide_in_sections.filter((row) => row.page === p_page)),
      discard_slide_in_draft: ({ p_page }, { tables }) => discard(tables.slide_in_sections.filter((row) => row.page === p_page)),
    },
  };
}
