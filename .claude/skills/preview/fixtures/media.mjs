// Settings → Media: a made-up library of about 30 images in three folders and
// Unfiled, three Drive videos, two Drive PDFs and one link, with tags, sizes
// and dimensions. Every name, size, tag and Drive id is invented. The images
// point at this app's own public files so the thumbnails draw.
//
// Some show as used without any new consumer rows: two share their URL with
// the storefront fixture's product_images, and the landing Hero override below
// is the hero's default picture, so the public landing page looks the same.
// A draft blog post (not on the public blog) features one image, links another
// in its body and embeds a Drive video by asset id, which is how a video with
// no hosted URL counts as used. Two images have no alt text. Every other image
// records the Owner as who added it. Asset ids start a0000000- (slice 02's
// duplicates fixture uses d0000000-).

const id = (n) => `a0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const folderId = (n) => `a0000000-0000-4000-8000-f${String(n).padStart(11, "0")}`;

const CAMPAIGN = { id: folderId(1), name: "Campaign 2026" };
const PRODUCTS = { id: folderId(2), name: "Product shots" };
const LIFESTYLE = { id: folderId(3), name: "Lifestyle" };

// [file, name, alt text, folder, tags, width, height, bytes, days ago, used days ago]
const IMAGES = [
  ["/m-pillow-417953-web.webp", "hero-grey-pillow-bed.webp", "A grey Mpillow on a made bed", CAMPAIGN, ["hero", "campaign"], 2400, 1600, 312_400, 3, 1],
  ["/m-pillow-317409-final---H-WEB.webp", "campaign-pillow-side.webp", "Mpillow from the side, showing its height", CAMPAIGN, ["campaign"], 2400, 1600, 284_100, 4, null],
  ["/m-pillow-317460-final---H-WEB.webp", "campaign-pillow-top.webp", "Mpillow seen from above", CAMPAIGN, ["campaign"], 2400, 1600, 266_900, 4, null],
  ["/m-pillow-3175012-final---H-WEB.webp", "campaign-pillow-angle.webp", "Mpillow at an angle on white", CAMPAIGN, ["campaign", "packshot"], 2400, 1600, 251_300, 5, null],
  ["/MpillowIGPostMay2025.zip-2.webp", "social-post-may-a.webp", "Square social post with the pillow and a quote", CAMPAIGN, ["social"], 1080, 1080, 198_000, 9, null],
  ["/MpillowIGPostMay2025.zip-5.webp", "social-post-may-b.webp", "Square social post about sleeping positions", CAMPAIGN, ["social"], 1080, 1080, 204_500, 9, null],
  ["/Mpillow_IG_Post_May_2025.webp", "social-post-may-c.webp", null, CAMPAIGN, ["social"], 1080, 1080, 176_200, 9, null],
  ["/Square_3waysleep.webp", "three-ways-to-sleep-square.webp", "Three sleeping positions on one pillow", CAMPAIGN, ["social", "sleep"], 1200, 1200, 143_800, 12, null],
  ["/basic-mpillow.webp", "mpillow-basic-packshot.webp", "Mpillow Basic on a white background", PRODUCTS, ["packshot", "basic"], 2000, 2000, 221_700, 20, 6],
  ["/DarkMpillowImage-WEB.jpg", "mpillow-premium-dark.jpg", "Mpillow Premium in a dark room", PRODUCTS, ["packshot", "premium"], 2400, 1600, 402_600, 20, null],
  ["/808907f4-ac2b-499a-ace6-69933883b2f5.webp", "mbolster-packshot.webp", "Mbolster on a white background", PRODUCTS, ["packshot", "mbolster"], 2000, 2000, 188_300, 22, null],
  ["/IMG_5110.webp", "slope-mattress.webp", "The Slope Mattress under a pillow", PRODUCTS, ["packshot"], 1600, 1200, 134_900, 25, 2],
  ["/cns-insert.png", "cervical-support-insert.png", "Cervical neck support insert", PRODUCTS, ["packshot", "cervical"], 1400, 1400, 512_800, 25, 2],
  ["/cns-pouch.png", "cervical-support-pouch.png", "Cervical neck support in its pouch", PRODUCTS, ["packshot", "cervical"], 1400, 1400, 488_100, 26, null],
  ["/cns-contact-point.png", "cervical-contact-point.png", "Where the neck meets the support", PRODUCTS, ["cervical", "diagram"], 1400, 1000, 301_400, 26, null],
  ["/3_compartment.webp", "three-compartments.webp", "The three filling compartments", PRODUCTS, ["fillings", "diagram"], 1600, 1000, 96_400, 30, null],
  ["/fillings.webp", "fillings-flat-lay.webp", "Pillow fillings laid out flat", PRODUCTS, ["fillings"], 1600, 1067, 158_700, 30, null],
  ["/five-sizes.webp", "five-sizes.webp", "The five pillow sizes side by side", PRODUCTS, ["sizes"], 1600, 900, 88_200, 33, null],
  ["/3way-side-sleep.jpg", "side-sleeper-bedroom.jpg", "A side sleeper on an Mpillow", LIFESTYLE, ["lifestyle", "sleep"], 2400, 1600, 356_000, 40, null],
  ["/DSC03705.webp", "bedroom-morning-light.webp", "Morning light over a made bed", LIFESTYLE, ["lifestyle"], 2400, 1600, 298_300, 41, null],
  ["/IMG_5097.jpg", "showroom-corner.jpg", null, LIFESTYLE, ["lifestyle", "showroom"], 1600, 1200, 245_900, 45, null],
  ["/mpillow_4.webp", "pillow-on-linen.webp", "Mpillow on linen sheets", LIFESTYLE, ["lifestyle"], 2000, 1333, 211_000, 47, null],
  ["/mpillow-cervical-neck.webp", "neck-alignment.webp", "A neck resting in line with the spine", LIFESTYLE, ["sleep", "cervical"], 2000, 1333, 187_600, 50, null],
  ["/diff-body-back-sleep.webp", "back-sleep-compare.webp", "Back sleeping on two pillow heights", LIFESTYLE, ["sleep", "diagram"], 1600, 900, 120_300, 52, null],
  ["/HeadDepth_800x.webp", "measure-head-depth.webp", "Measuring head depth", null, ["measure"], 800, 800, 42_100, 60, null],
  ["/NeckDepth.webp", "measure-neck-depth.webp", "Measuring neck depth", null, ["measure"], 800, 800, 39_800, 60, null],
  ["/shoulderlength.webp", "measure-shoulder.webp", "Measuring shoulder length", null, ["measure"], 800, 800, 44_600, 61, null],
  ["/sizecomparison.webp", "size-comparison.webp", "Pillow sizes compared to a ruler", null, ["sizes"], 1600, 900, 101_200, 70, null],
  ["/wash-care.webp", "wash-care-label.webp", "Wash care instructions", null, [], 1200, 800, 64_900, 90, null],
  ["/stitch-inner-component.webp", "inner-stitching.webp", "Close-up of the inner stitching", null, [], 1600, 1067, null, 120, null],
];

export default function media({ now }) {
  const ago = (days) => (days == null ? null : new Date(now.getTime() - days * 86_400_000).toISOString());
  const row = (n, fields) => ({
    id: id(n),
    alt_text: null,
    hosted_url: null,
    drive_file_id: null,
    drive_url: null,
    mime_type: null,
    byte_size: null,
    width: null,
    height: null,
    folder_id: null,
    tags: [],
    imported_at: null,
    last_used_at: null,
    created_by: null,
    ...fields,
    updated_at: fields.created_at,
  });
  const drive = (n) => `1PreviewMediaSample${String(n).padStart(14, "0")}`;

  const images = IMAGES.map(([file, name, alt, folder, tags, width, height, bytes, days, used], i) =>
    row(i + 1, {
      kind: "image",
      name,
      alt_text: alt,
      hosted_url: file,
      mime_type: file.endsWith(".png") ? "image/png" : file.endsWith(".jpg") ? "image/jpeg" : "image/webp",
      byte_size: bytes,
      width,
      height,
      folder_id: folder?.id ?? null,
      tags,
      last_used_at: ago(used),
      created_by: i % 2 === 0 ? "member-owner" : null,
      created_at: ago(days),
    }),
  );

  const VIDEO_USED = id(101);
  const driveFiles = [
    row(101, { kind: "video", name: "Fitting walkthrough.mp4", drive_file_id: drive(1), mime_type: "video/mp4", byte_size: 48_200_000, folder_id: CAMPAIGN.id, tags: ["fitting"], created_at: ago(8) }),
    row(102, { kind: "video", name: "Showroom tour.mov", drive_file_id: drive(2), mime_type: "video/quicktime", byte_size: 131_500_000, folder_id: LIFESTYLE.id, tags: ["showroom"], created_at: ago(35) }),
    row(103, { kind: "video", name: "How to wash the cover.mp4", drive_file_id: drive(3), hosted_url: "/wash-care.webp", mime_type: "video/mp4", byte_size: 22_900_000, tags: ["care"], created_at: ago(64) }),
    row(104, { kind: "pdf", name: "Care guide.pdf", drive_file_id: drive(4), mime_type: "application/pdf", byte_size: 2_400_000, folder_id: PRODUCTS.id, tags: ["care"], created_at: ago(28) }),
    row(105, { kind: "pdf", name: "Size chart.pdf", drive_file_id: drive(5), mime_type: "application/pdf", byte_size: 860_000, tags: ["sizes"], created_at: ago(75) }),
  ].map((r) => ({ ...r, drive_url: `https://drive.google.com/file/d/${r.drive_file_id}/view`, imported_at: r.created_at }));
  const link = row(106, { kind: "link", name: "Press kit (external)", tags: ["press"], created_at: ago(100) });

  return {
    tables: {
      media_folders: [CAMPAIGN, PRODUCTS, LIFESTYLE].map((f, i) => ({
        ...f,
        created_at: ago(120 - i),
        updated_at: ago(120 - i),
      })),
      media_assets: [...images, ...driveFiles, link],
      site_settings: [{ key: "landing_hero", value: "/m-pillow-417953-web.webp" }],
      blog_posts: [
        {
          id: "a0000000-0000-4000-8000-00000000b001",
          slug: "sample-draft-what-a-fitting-looks-like",
          status: "draft",
          content: {
            "en-US": {
              title: "Sample draft: what a fitting looks like",
              description: "A sample draft for the media library preview.",
              sub_header: "",
              body: "## Before you come in\n\n![Measuring neck depth](/NeckDepth.webp)\n\nSample text for the preview only.",
              seo_keywords: [],
              video: { media_asset_id: VIDEO_USED },
            },
          },
          image_url: "/basic-mpillow.webp",
          author: "Mpillow",
          labels: [],
          published_at: null,
          content_updated_at: ago(2),
          created_at: ago(2),
          updated_at: ago(2),
        },
      ],
    },
  };
}
