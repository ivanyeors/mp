// Company → Assets: one made-up link of each kind the page tells apart, so
// every icon, the image thumbnail and both ways of opening (the in-page viewer
// and a new tab) show. None of the Drive ids, artifacts or videos exist; the
// image is this app's own public file so its thumbnail draws. Scenario
// `no-assets` leaves the page empty.

import { OWNER } from "./base.mjs";

export default function companyAssets({ scenario, now }) {
  if (scenario === "no-assets") return {};
  const origin = `http://localhost:${process.env.PREVIEW_PORT ?? 3100}`;
  const drive = (n) => `1PreviewSampleFile${String(n).padStart(15, "0")}`;
  const links = [
    ["Brand guidelines 2027.pdf", `https://drive.google.com/file/d/${drive(1)}/view?usp=sharing`, "application/pdf"],
    ["Showroom walkthrough.mov", `https://drive.google.com/file/d/${drive(2)}/view`, "video/quicktime"],
    ["Mpillow Basic hero shot", `${origin}/basic-mpillow.webp`, null],
    ["Wholesale price list", `https://docs.google.com/spreadsheets/d/${drive(3)}/edit#gid=0`, "application/vnd.google-apps.spreadsheet"],
    ["Fitting script for new staff", `https://docs.google.com/document/d/${drive(4)}/edit`, "application/vnd.google-apps.document"],
    ["Partner pitch deck", `https://docs.google.com/presentation/d/${drive(5)}/edit`, "application/vnd.google-apps.presentation"],
    ["Product photos (shared folder)", `https://drive.google.com/drive/folders/${drive(6)}`, "application/vnd.google-apps.folder"],
    ["Monthly numbers dashboard", "https://claude.ai/artifact/PreviewSampleArtifact01", null],
    ["How to fold the 6D filling", "https://www.youtube.com/watch?v=PreviewVid01", null],
    ["Supplier portal", "https://supplier.example.com/orders", null],
  ];
  return {
    tables: {
      company_assets: links.map(([title, url, mime_type], i) => ({
        id: `00000000-0000-4000-8000-0000000a55${String(i).padStart(2, "0")}`,
        url,
        title,
        mime_type,
        added_by: OWNER.email,
        created_at: new Date(now.getTime() - (i * 3 + 1) * 86_400_000).toISOString(),
      })),
    },
  };
}
