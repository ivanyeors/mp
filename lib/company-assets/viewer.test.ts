import { describe, expect, it } from "vitest";
import { describeAssetLink, fallbackAssetTitle, parseWebUrl } from "@/lib/company-assets/viewer";

const FILE_ID = "1AbCdEfGhIjKlMnOpQrStUvWxYz012345";

describe("a pasted Google Drive link", () => {
  it("opens a file in Drive's own preview, whatever the share link looks like", () => {
    const preview = { type: "frame", src: `https://drive.google.com/file/d/${FILE_ID}/preview` };
    for (const url of [
      `https://drive.google.com/file/d/${FILE_ID}/view?usp=sharing`,
      `https://drive.google.com/file/d/${FILE_ID}/edit`,
      `https://drive.google.com/open?id=${FILE_ID}`,
      `https://drive.google.com/uc?id=${FILE_ID}&export=download`,
    ]) {
      expect(describeAssetLink(url), url).toMatchObject({ source: "Google Drive", driveFileId: FILE_ID, viewer: preview });
    }
  });

  it("is a plain file until Drive says what it is", () => {
    const url = `https://drive.google.com/file/d/${FILE_ID}/view`;
    expect(describeAssetLink(url).kind).toBe("file");
    expect(describeAssetLink(url, "application/pdf").kind).toBe("pdf");
    expect(describeAssetLink(url, "image/jpeg").kind).toBe("image");
    expect(describeAssetLink(url, "video/quicktime").kind).toBe("video");
    expect(describeAssetLink(url, "application/zip").kind).toBe("file");
  });

  it("shows a folder as a list of its files", () => {
    const folder = { kind: "folder", viewer: { type: "frame", src: `https://drive.google.com/embeddedfolderview?id=${FILE_ID}#grid` } };
    expect(describeAssetLink(`https://drive.google.com/drive/folders/${FILE_ID}?usp=drive_link`)).toMatchObject(folder);
    expect(describeAssetLink(`https://drive.google.com/drive/u/0/folders/${FILE_ID}`)).toMatchObject(folder);
    expect(describeAssetLink(`https://drive.google.com/open?id=${FILE_ID}`, "application/vnd.google-apps.folder")).toMatchObject(folder);
  });

  it("is only a link when it names no file", () => {
    expect(describeAssetLink("https://drive.google.com/drive/my-drive")).toEqual({
      kind: "link",
      source: "Google Drive",
      driveFileId: null,
      viewer: null,
    });
  });
});

describe("a pasted Google Docs, Sheets or Slides link", () => {
  it.each([
    ["document", "doc", "Google Docs"],
    ["spreadsheets", "sheet", "Google Sheets"],
    ["presentation", "slides", "Google Slides"],
  ])("previews a %s link as a %s", (path, kind, source) => {
    expect(describeAssetLink(`https://docs.google.com/${path}/d/${FILE_ID}/edit?gid=0#gid=0`)).toEqual({
      kind,
      source,
      driveFileId: FILE_ID,
      viewer: { type: "frame", src: `https://docs.google.com/${path}/d/${FILE_ID}/preview` },
    });
  });

  it("does not guess a preview for a form or a published link", () => {
    expect(describeAssetLink(`https://docs.google.com/forms/d/${FILE_ID}/viewform`).viewer).toBeNull();
    expect(describeAssetLink("https://docs.google.com/document/d/e/2PACX-1vTabc/pub").viewer).toBeNull();
  });
});

describe("a pasted YouTube link", () => {
  it.each([
    "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=12s",
    "https://youtu.be/dQw4w9WgXcQ?si=abc",
    "https://www.youtube.com/shorts/dQw4w9WgXcQ",
    "https://m.youtube.com/watch?v=dQw4w9WgXcQ",
  ])("plays %s in the page", (url) => {
    expect(describeAssetLink(url)).toMatchObject({
      kind: "video",
      source: "YouTube",
      viewer: { type: "frame", src: "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ" },
    });
  });

  it("is only a link for a channel or a search", () => {
    expect(describeAssetLink("https://www.youtube.com/@mpillow").viewer).toBeNull();
    expect(describeAssetLink('https://www.youtube.com/watch?v="><script>').viewer).toBeNull();
  });
});

describe("a pasted Claude artifact link", () => {
  it.each([
    "https://claude.ai/artifact/6B35QLrMYbF2zEvc2Refdo",
    "https://claude.ai/code/artifact/0b6f3a52-1c0e-4d55-9a57-6f1f6f3f9a10",
    "https://claude.ai/public/artifacts/0b6f3a52-1c0e-4d55-9a57-6f1f6f3f9a10",
  ])("is an artifact that opens in a new tab, since claude.ai cannot be framed: %s", (url) => {
    expect(describeAssetLink(url)).toEqual({ kind: "artifact", source: "Claude", driveFileId: null, viewer: null });
    expect(fallbackAssetTitle(url)).toBe("Untitled Claude artifact");
  });

  it("is only a link for any other claude.ai page", () => {
    expect(describeAssetLink("https://claude.ai/chat/0b6f3a52")).toMatchObject({ kind: "link", source: "claude.ai" });
  });
});

describe("a pasted link straight to a file", () => {
  it("shows an image, plays a video and frames a PDF by the file's extension", () => {
    expect(describeAssetLink("https://cdn.example.com/a/Logo%20pack.PNG?v=2")).toMatchObject({
      kind: "image",
      source: "cdn.example.com",
      viewer: { type: "image", src: "https://cdn.example.com/a/Logo%20pack.PNG?v=2" },
    });
    expect(describeAssetLink("https://www.example.com/clips/intro.mp4")).toMatchObject({
      kind: "video",
      source: "example.com",
      viewer: { type: "video", src: "https://www.example.com/clips/intro.mp4" },
    });
    expect(describeAssetLink("https://example.com/files/price-list.pdf#page=2")).toMatchObject({
      kind: "pdf",
      viewer: { type: "frame", src: "https://example.com/files/price-list.pdf#page=2" },
    });
  });

  it("frames no other page: a web page is a link to open", () => {
    expect(describeAssetLink("https://www.canva.com/design/DAF123/view")).toEqual({
      kind: "link",
      source: "canva.com",
      driveFileId: null,
      viewer: null,
    });
    expect(describeAssetLink("https://example.com/report.pdf.html").viewer).toBeNull();
  });
});

describe("what is not a web link", () => {
  it.each(["javascript:alert(1)", "data:text/html,<script>alert(1)</script>", "file:///etc/passwd", "drive.google.com/file", "", "   "])(
    "refuses %j",
    (input) => {
      expect(parseWebUrl(input)).toBeNull();
      expect(describeAssetLink(input).viewer).toBeNull();
    },
  );

  it("accepts a link pasted with spaces round it", () => {
    expect(parseWebUrl("  https://example.com/a.pdf \n")?.toString()).toBe("https://example.com/a.pdf");
  });
});

describe("the name a link gets when nobody types one", () => {
  it("is the file name for a link straight to a file", () => {
    expect(fallbackAssetTitle("https://cdn.example.com/a/Logo%20pack.png?v=2")).toBe("Logo pack.png");
    expect(fallbackAssetTitle("https://example.com/files/price-list.pdf")).toBe("price-list.pdf");
  });

  it("says what kind of Google file it is when Drive gave no name", () => {
    expect(fallbackAssetTitle(`https://docs.google.com/spreadsheets/d/${FILE_ID}/edit`)).toBe("Untitled Google Sheets sheet");
    expect(fallbackAssetTitle(`https://drive.google.com/drive/folders/${FILE_ID}`)).toBe("Untitled Google Drive folder");
    expect(fallbackAssetTitle("https://youtu.be/dQw4w9WgXcQ")).toBe("Untitled YouTube video");
  });

  it("is the site for any other page", () => {
    expect(fallbackAssetTitle("https://www.canva.com/design/DAF123/view")).toBe("canva.com");
  });
});
