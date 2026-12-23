import type { PageGuide } from "../types";

const MEDIA = { label: "Media", href: "/settings/media" };
const DUPLICATES = { label: "Duplicates", href: "/settings/media?tab=duplicates" };
const LANDING_IMAGES = { label: "Landing images", href: "/settings/media?tab=landing" };
const GOOGLE_PROFILE = { label: "Google profile", href: "/settings/media?tab=google" };
const NEEDS_EDIT = "You need Media: make changes.";

export const MEDIA_PAGE_GUIDE: PageGuide = {
  slug: "media",
  href: "/settings/media",
  area: "Landing site",
  title: "Media",
  summary: "Every image, video and PDF the site uses. Upload files, sort them into folders and tags, and see where each one is used.",
  updated: "23 December 2026",
  tour: {
    id: "media-tour",
    path: "/settings/media",
    alt: "The Media page on the Library tab: folders on the left, search and filters at the top, then the files.",
    marks: [
      { find: "Add media", label: "Add media uploads images or imports files from Google Drive." },
      { find: "Folders", label: "Folders sort the library. Unfiled holds the files that are in no folder." },
      { find: "Search name, alt text or tag", label: "Search by file name, alt text or tag." },
      { find: "Usage", label: "Show only the files that are in use, unused or missing alt text." },
      { find: "Duplicates", label: "Duplicates lists files that were uploaded twice or look alike." },
      { find: "Landing images", label: "Landing images sets the pictures in the front page's image slots." },
      { find: "Google profile", label: "Google profile sends library images to the Mpillow profile on Google Maps and Search." },
    ],
  },
  tasks: [
    {
      id: "upload-images",
      title: "Upload images",
      summary: "Add pictures from your computer, or bring files in from Google Drive.",
      needs: NEEDS_EDIT,
      steps: [
        { text: "Open Media.", go: MEDIA },
        { text: "To put the new files in a folder, press that folder under Folders first." },
        {
          text: "Press Add media, then Upload files, and choose your images. You can also drag images onto the library.",
          shot: {
            id: "media-upload-images",
            path: "/settings/media",
            alt: "The Add media menu open, with its three ways to add files.",
            clicks: ["Add media"],
            marks: [
              { find: "Upload files", label: "Choose images from your computer." },
              { find: "Select from Drive", label: "Browse Google Drive and pick files." },
              { find: "Paste a Drive link", label: "Import one file from its Google Drive link." },
            ],
          },
        },
        { text: "Watch the uploads panel in the bottom right corner. Each file says Uploaded when it is done." },
        { text: "If a file says Already in the library, press Use existing to open the copy you have, or Upload anyway to add a second copy." },
        { text: "For a file in Google Drive, choose Select from Drive or Paste a Drive link in the same menu. Images are copied to the site. Videos and PDFs stay in Drive and are linked." },
      ],
    },
    {
      id: "find-file",
      title: "Find a file",
      summary: "Search the library and narrow it by folder, kind, use and tag.",
      steps: [
        { text: "Open Media.", go: MEDIA },
        { text: "Type in the search box. It looks at file names, alt text and tags." },
        { text: "Narrow the list with Kind (Images, Videos, PDFs or Links), Usage (In use, Unused or Missing alt text) and Tag." },
        { text: "Press a folder under Folders. All media shows everything." },
        { text: "Use Sort to change the order, for example Newest, Largest or Recently used." },
        { text: "Each filter you set appears under the search box. Press one to remove it, or press Clear filters." },
        { text: "Grid view shows pictures. List view shows a table with Dimensions, Size, Folder, Tags, Uses and Added." },
      ],
    },
    {
      id: "edit-details",
      title: "Edit a file's name, alt text, folder and tags",
      summary: "Open a file to describe it and file it.",
      needs: NEEDS_EDIT,
      steps: [
        {
          text: "Open Media and press a file. Its details open in a panel on the right.",
          go: MEDIA,
          shot: {
            id: "media-edit-details",
            path: "/settings/media",
            alt: "A file opened from the library: its preview and file facts, above the details you can edit.",
            clicks: ["hero-grey-pillow-bed.webp"],
            crop: "dialog",
          },
        },
        { text: "Under Details, change Name. For an image, fill in Alt text: describe what is in the photo for people who cannot see it." },
        { text: "Choose a Folder, or Unfiled." },
        { text: "Under Tags, type a tag and press Enter. Press the × on a tag to remove it." },
        { text: "Press Save." },
        { text: "Use the two arrows at the top of the panel to move to the previous or next file." },
      ],
    },
    {
      id: "organise-files",
      title: "Move or tag several files at once",
      summary: "Select files, then move, tag, download or list them together.",
      needs: "You need Media: make changes to move, tag or delete. Anyone who can open Media can copy, download and export.",
      steps: [
        { text: "Open Media.", go: MEDIA },
        { text: "To make a folder, press New folder under Folders, type its name and press Create." },
        { text: "Point at a file and tick the box in its top left corner. Tick more files the same way." },
        { text: "A bar appears at the bottom and shows how many files are selected." },
        { text: "Press Move to and choose a folder, or Unfiled." },
        { text: "Press Tag to add a tag to every selected file, or to remove one from them." },
        { text: "Copy URLs copies the files' web addresses. Download saves them as one zip. Export list saves a CSV list of them." },
        { text: "Press Clear to unselect." },
      ],
    },
    {
      id: "replace-or-delete",
      title: "See where a file is used, then replace or delete it",
      summary: "Check what shows a file before you swap it or remove it.",
      needs: NEEDS_EDIT,
      steps: [
        { text: "Open Media and press the file.", go: MEDIA },
        { text: "Scroll to Used in. It lists every place that shows this file. Where a row is a link, press it to go to that place." },
        { text: "To swap the file for another one, press Replace everywhere, choose the file to use instead and press Replace." },
        { text: "To remove the file, press Delete. If nothing uses it, confirm with Delete file." },
        { text: "If the file is in use, the box lists where. Press Replace first to swap it before you delete, or Delete anyway to delete it and leave those places with a missing file." },
        { text: "To delete several files, select them and press Delete in the bar at the bottom. Only the unused ones are deleted." },
      ],
    },
    {
      id: "merge-duplicates",
      title: "Merge duplicate files",
      summary: "Keep one copy of a picture that is in the library more than once, and move every use to it.",
      needs: NEEDS_EDIT,
      steps: [
        {
          text: "Open Media and press Duplicates.",
          go: DUPLICATES,
          shot: {
            id: "media-merge-duplicates",
            path: "/settings/media?tab=duplicates",
            alt: "The Duplicates tab: groups of files that are the same or look alike, with a choice of which to keep.",
            marks: [
              { find: "Suggested", label: "Suggested marks the copy the page proposes to keep." },
              { find: "Keep this one", label: "Choose the copy to keep." },
            ],
          },
        },
        { text: "If the page says some images have not been checked yet, press Check now and let it finish." },
        { text: "Each group is Same file or Looks alike. In a Looks alike group, press a picture for a larger view and make sure they really are the same picture." },
        { text: "Choose Keep this one on the copy you want to keep." },
        { text: "Tick Merge into the kept one on each copy to merge. In a Same file group they are already ticked." },
        { text: "Press the Merge button under the group and read what will happen. Then press the button that starts Merge and delete." },
        { text: "If the files in a group are not duplicates, press Not duplicates to hide the group." },
      ],
    },
    {
      id: "set-landing-image",
      title: "Change a landing page image",
      summary: "Choose the picture shown in one of the front page's image slots, such as Hero or Marquee.",
      needs: NEEDS_EDIT,
      steps: [
        {
          text: "Open Media and press Landing images.",
          go: LANDING_IMAGES,
          shot: {
            id: "media-set-landing-image",
            path: "/settings/media?tab=landing",
            alt: "The Landing images tab: one card for each image slot on the front page.",
          },
        },
        { text: "Press the picture of the slot you want to change." },
        { text: "Pick an image from the library. You can search by name, alt text or tag. The slot is updated as soon as you pick." },
        { text: "A slot that uses your own image says Custom. To go back to the built-in image, press the round arrow beside Custom, then Reset to default." },
      ],
    },
    {
      id: "add-google-photos",
      title: "Put photos on the Google profile",
      summary: "Send images from the library to the Mpillow profile on Google Maps and Search, or take one off.",
      needs: NEEDS_EDIT,
      steps: [
        { text: "Open Media and press Google profile. The photos we have already sent are listed here.", go: GOOGLE_PROFILE },
        { text: "Press Add photos, then pick up to 10 images. You can search by name, alt text or tag." },
        { text: "Beside the search box, open Shows and choose what the photos show, such as Product, Interior or Team. Cover and Logo replace the profile's cover photo and logo." },
        { text: "Press Send to Google. If a photo does not go through, the window says which one and why, and Try again sends it again." },
        { text: "To take a photo off Google, press the bin on its card, then Remove from Google. The image stays in the library." },
      ],
    },
  ],
  goodToKnow: [
    "Deleting a file cannot be undone. A file that an email campaign uses cannot be deleted at all, because a sent email keeps showing it.",
    "Replace everywhere does not change email campaigns or product slides. They keep the old file.",
    "Merging moves every use to the kept file, adds the other copies' tags to it, then deletes those copies for good.",
    "Folders and tags only organise the library. Nothing on the site changes when you move, rename or tag a file. Deleting a folder moves its files to Unfiled.",
    "Not duplicates hides a group in the browser you are using only. Show hidden brings the hidden groups back.",
    "Only images can be uploaded from your computer. A picture used only in a draft still counts as in use.",
    "Google checks a new photo before showing it, usually within a day or two. Photos that customers add to the profile are not listed on the Google profile tab.",
    "The Google profile tab needs the Google Business Profile connection, the same one that posts replies to Google reviews. When it is missing, the tab says so and links to where it is checked.",
  ],
  related: ["page-builder", "blogs", "products", "campaigns", "partners"],
  keywords: ["images", "photos", "pictures", "upload", "library", "alt text", "google drive", "folders", "google maps", "google business profile"],
};
