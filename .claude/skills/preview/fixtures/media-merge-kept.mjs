// Settings → Media, Duplicates, `--scenario media-merge-kept` only: a made-up
// draft Email campaign whose image block shows d…02, the second copy in the
// Same file pair of fixtures/media-duplicates.mjs. Merging that pair then
// keeps d…02 and reports the campaign, which is how a merge result with a
// kept file is shown. Every other run is unchanged.

const DUPLICATE = "d0000000-0000-4000-8000-000000000002";

export default function mediaMergeKept({ scenario, now }) {
  if (scenario !== "media-merge-kept") return {};
  const ago = (days) => new Date(now.getTime() - days * 86_400_000).toISOString();
  return {
    tables: {
      email_campaigns: [
        {
          id: "d0000000-0000-4000-8000-0000000002e1",
          name: "Bedroom refresh",
          subject: "A fresh look for your bed",
          preheader: null,
          body: "A fresh look for your bed.",
          content: { blocks: [{ type: "image", image: { asset: DUPLICATE } }] },
          greeting: true,
          button_label: null,
          button_target: null,
          button_url: null,
          audience: "subscribed",
          segment_id: null,
          exclude_segment_ids: [],
          created_by_profile_id: null,
          created_at: ago(4),
          updated_at: ago(4),
          locked_at: null,
          archived_at: null,
        },
      ],
    },
  };
}
