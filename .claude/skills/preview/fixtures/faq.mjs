// Sample FAQ for Settings → FAQ and the public /faq page. The app fills an
// empty FAQ from lib/faq/defaults.ts once per server start, so after a data
// reset the page would be empty until the server restarts; these rows make
// every load the same. The categories carry the real ones' names; the
// questions are short and made up.

const cat = (n) => `fa000000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`;
const item = (n) => `fa100000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`;

const CATEGORIES = [
  ["about-mpillow", "About Mpillow", "关于 Mpillow", [
    ["sample-what-is-mpillow", "What is Mpillow?", "A pillow you can adjust to your own height and shape."],
    ["sample-which-positions", "Which sleeping positions does it suit?", "Back, side and mixed sleepers."],
  ]],
  ["care-maintenance", "Care & Maintenance", "护理与保养", [
    ["sample-can-i-wash", "Can I wash my Mpillow?", "The case and cover sheets can be washed. Sample text."],
    ["sample-how-often-fluff", "How often should I fluff it?", "About once a week. Sample text."],
  ]],
  ["warranty", "Warranty", "保修", [
    ["sample-warranty-length", "How long is the warranty?", "Sample text for the preview only."],
  ]],
  ["returns-refund", "Returns & Refund", "退货与退款", [
    ["sample-wrong-size", "Can I exchange a wrong size?", "Sample text for the preview only."],
    ["sample-refund-time", "How long does a refund take?", "Sample text for the preview only."],
  ]],
  ["shipping", "Shipping", "配送", [
    ["sample-how-long-to-ship", "How long does shipping take?", "Sample text for the preview only."],
    ["sample-track-shipment", "How do I track my shipment?", "Sample text for the preview only."],
  ]],
];

export default function faq({ now }) {
  const at = new Date(now.getTime() - 30 * 86400e3).toISOString();
  const faq_categories = [];
  const faq_items = [];
  CATEGORIES.forEach(([key, en, zh, items], ci) => {
    faq_categories.push({ id: cat(ci + 1), key, labels: { "en-US": en, "zh-CN": zh }, position: ci, visible: true, created_at: at, updated_at: at });
    items.forEach(([slug, question, answer], ii) => {
      faq_items.push({
        id: item(faq_items.length + 1),
        category_id: cat(ci + 1),
        slug,
        content: { "en-US": { question, answer }, "zh-CN": { question, answer } },
        position: ii,
        visible: true,
        created_at: at,
        updated_at: at,
      });
    });
  });
  return { tables: { faq_categories, faq_items } };
}
