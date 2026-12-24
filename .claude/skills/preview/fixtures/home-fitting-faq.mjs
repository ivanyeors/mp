// The home fitting FAQ, on /home-fitting and in its slide-in. The app fills an
// empty page FAQ from lib/page-faq/defaults.ts once per server start, so after a
// data reset it would be missing until the server restarts; these rows are that
// same default copy, so every load is the same.

import { PAGE_FAQ_DEFAULTS } from "../../../../lib/page-faq/defaults.ts";

const SET_ID = "fa200000-0000-4000-8000-000000000001";

export default function homeFittingFaq({ now }) {
  const at = now.toISOString();
  const { surfaceKey, titles, items } = PAGE_FAQ_DEFAULTS.find((d) => d.surfaceKey === "home-fitting");
  return {
    tables: {
      faq_page_sets: [
        { id: SET_ID, surface_key: surfaceKey, titles, visible: true, created_at: at, updated_at: at },
      ],
      faq_page_items: items.map(({ slug, content }, i) => ({
        id: `fa300000-0000-4000-8000-0000000000${String(i + 1).padStart(2, "0")}`,
        set_id: SET_ID,
        slug,
        content,
        position: i,
        visible: true,
        created_at: at,
        updated_at: at,
      })),
    },
  };
}
