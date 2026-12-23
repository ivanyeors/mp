import type { PageGuide } from "../types";

const BLOGS = { label: "Blogs", href: "/settings/blogs" };
const NEEDS_EDIT = "You need Blogs: make changes.";

export const BLOGS_PAGE_GUIDE: PageGuide = {
  slug: "blogs",
  href: "/settings/blogs",
  area: "Landing site",
  title: "Blogs",
  summary: "The posts on the public blog. Write a post in English and Chinese, give it a picture, and choose when it is published.",
  updated: "23 December 2026",
  tour: {
    id: "blogs-tour",
    path: "/settings/blogs",
    alt: "The Blogs page: a list of posts with their status, author and publish date.",
    marks: [
      { find: "New post", label: "New post starts an empty post." },
      { find: "Title", label: "Each row is one post, shown by its English title." },
      { find: "Status", label: "Draft, Published or Unpublished. Only Published posts are on the public blog." },
      { find: "Actions", label: "Edit a post, publish or unpublish it, or delete it." },
    ],
  },
  tasks: [
    {
      id: "write-post",
      title: "Write a new post",
      summary: "Start a post, write it in one or both languages and save it as a draft.",
      needs: NEEDS_EDIT,
      steps: [
        { text: "Open Blogs and press New post.", go: BLOGS },
        { text: "Type the Title. Leave Slug empty to have the web address made from the title, or press Auto-generate from title." },
        { text: "Add a Sub-header if you want one, then write the post in Body. Body supports Markdown formatting." },
        { text: "Fill in SEO description and SEO keywords. The counter under the description tells you when it is too long for search results." },
        { text: "Press 中文 at the top to write the Chinese version. Each language has its own Title, Sub-header, SEO fields and Body." },
        { text: "Press Save. Unless you changed Status, the post is saved as a Draft and is not on the public blog yet." },
      ],
    },
    {
      id: "edit-post",
      title: "Edit a post",
      summary: "Open a post from the list and change its words.",
      needs: NEEDS_EDIT,
      steps: [
        { text: "Open Blogs.", go: BLOGS },
        { text: "Press the pencil at the end of the post's row." },
        {
          text: "Change the text. Use English and 中文 at the top to switch between the two versions.",
          shot: {
            id: "blogs-edit-post",
            path: "/settings/blogs/b0000000-0000-4000-8000-000000000001",
            alt: "A blog post open for editing: the language buttons, then Slug, Title and the other fields.",
            marks: [
              { find: "English", label: "Switch between the English and Chinese versions of the post." },
              { find: "Save", label: "Save keeps your changes and leaves Status as it is." },
              { find: "Save and publish", label: "Save and publish saves and puts the post on the public blog." },
            ],
          },
        },
        { text: "Press Save. The post keeps the Status it had." },
      ],
    },
    {
      id: "set-hero-image",
      title: "Set the post's main picture",
      summary: "Choose the picture that goes with the post.",
      needs: "You need Blogs: make changes. Uploading a new picture also needs Media: make changes.",
      steps: [
        { text: "Open Blogs and open the post.", go: BLOGS },
        { text: "Scroll down to Hero image URL." },
        { text: "Press Browse Media and pick a picture from the media library. You can also upload one there." },
        { text: "Or paste the picture's web address into Hero image URL." },
        { text: "Press Save." },
      ],
    },
    {
      id: "publish-post",
      title: "Publish or unpublish a post",
      summary: "Put a post on the public blog, or take it off again.",
      needs: NEEDS_EDIT,
      steps: [
        { text: "Open Blogs.", go: BLOGS },
        { text: "To publish from the list, press the eye in the post's row. Its Status changes to Published." },
        { text: "To take a post off the blog, press the crossed-out eye in its row. Its Status changes to Unpublished." },
        { text: "From inside a post, press Save and publish to save your changes and publish in one go." },
        { text: "Or choose Draft, Published or Unpublished under Status and press Save." },
      ],
    },
    {
      id: "delete-post",
      title: "Delete a post",
      summary: "Remove a post for good.",
      needs: NEEDS_EDIT,
      steps: [
        { text: "Open Blogs.", go: BLOGS },
        { text: "Press the red bin at the end of the post's row." },
        { text: "Confirm when asked. The post is deleted and this page has no way to bring it back." },
      ],
    },
  ],
  goodToKnow: [
    "Only Published posts are on the public blog. Draft and Unpublished posts are only seen here.",
    "Slug is the post's web address: /blog/ followed by the slug. It takes lowercase letters, numbers and hyphens only, and two posts cannot share one.",
    "Author, Status, Hero image URL and Global labels are the same for both languages. Everything else is written once per language.",
    "A language that has text but no title cannot be saved. Add a title there, or clear that language.",
    "Each time you save a post whose Status is Published, its Published date changes to the day of that save.",
    "To only stop showing a post, unpublish it instead of deleting it.",
  ],
  related: ["media", "page-builder", "faq"],
  keywords: ["posts", "articles", "news", "writing", "seo", "publish", "slug"],
};
