export type AssetKind = "image" | "video" | "pdf" | "doc" | "sheet" | "slides" | "folder" | "file" | "artifact" | "link";

export type AssetViewer = { type: "frame" | "image" | "video"; src: string };

export type AssetLink = {
  kind: AssetKind;
  source: string;
  driveFileId: string | null;
  viewer: AssetViewer | null;
};

const EXTENSION_KINDS: Record<string, "image" | "video" | "pdf"> = {
  png: "image", jpg: "image", jpeg: "image", gif: "image", webp: "image", avif: "image", svg: "image",
  mp4: "video", webm: "video", mov: "video", m4v: "video", ogv: "video",
  pdf: "pdf",
};

const GOOGLE_EDITORS: Record<string, { kind: AssetKind; source: string }> = {
  document: { kind: "doc", source: "Google Docs" },
  spreadsheets: { kind: "sheet", source: "Google Sheets" },
  presentation: { kind: "slides", source: "Google Slides" },
};

const GOOGLE_MIME_KINDS: Record<string, AssetKind> = {
  "application/vnd.google-apps.document": "doc",
  "application/vnd.google-apps.spreadsheet": "sheet",
  "application/vnd.google-apps.presentation": "slides",
  "application/vnd.google-apps.folder": "folder",
  "application/pdf": "pdf",
};

const ID = "[A-Za-z0-9_-]{6,}";

function kindOfMime(mimeType: string | null | undefined): AssetKind | null {
  if (!mimeType) return null;
  if (mimeType.startsWith("image/")) return "image";
  if (mimeType.startsWith("video/")) return "video";
  return GOOGLE_MIME_KINDS[mimeType] ?? null;
}

export function parseWebUrl(input: string): URL | null {
  try {
    const url = new URL(input.trim());
    return url.protocol === "https:" || url.protocol === "http:" ? url : null;
  } catch {
    return null;
  }
}

function driveLink(url: URL, mimeType: string | null | undefined): AssetLink | null {
  const source = "Google Drive";
  const folderId = url.pathname.match(new RegExp(`/folders/(${ID})`))?.[1];
  const fileId = url.pathname.match(new RegExp(`/file/d/(${ID})`))?.[1] ?? url.searchParams.get("id")?.match(new RegExp(`^${ID}$`))?.[0];
  const known = kindOfMime(mimeType);
  if (folderId || (fileId && known === "folder")) {
    const id = (folderId ?? fileId)!;
    return { kind: "folder", source, driveFileId: id, viewer: { type: "frame", src: `https://drive.google.com/embeddedfolderview?id=${id}#grid` } };
  }
  if (!fileId) return null;
  return { kind: known ?? "file", source, driveFileId: fileId, viewer: { type: "frame", src: `https://drive.google.com/file/d/${fileId}/preview` } };
}

function editorLink(url: URL): AssetLink | null {
  const match = url.pathname.match(new RegExp(`^/(document|spreadsheets|presentation)/d/(${ID})`));
  if (!match) return null;
  const { kind, source } = GOOGLE_EDITORS[match[1]];
  return { kind, source, driveFileId: match[2], viewer: { type: "frame", src: `https://docs.google.com/${match[1]}/d/${match[2]}/preview` } };
}

function youtubeLink(url: URL, host: string): AssetLink | null {
  const id =
    host === "youtu.be"
      ? url.pathname.slice(1)
      : url.pathname === "/watch"
        ? url.searchParams.get("v")
        : url.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)/)?.[1];
  if (!id || !new RegExp(`^${ID}$`).test(id)) return null;
  return { kind: "video", source: "YouTube", driveFileId: null, viewer: { type: "frame", src: `https://www.youtube-nocookie.com/embed/${id}` } };
}

function artifactLink(url: URL): AssetLink | null {
  if (!/^\/(?:code\/)?(?:public\/)?artifacts?\/[A-Za-z0-9_-]+/.test(url.pathname)) return null;
  return { kind: "artifact", source: "Claude", driveFileId: null, viewer: null };
}

export function describeAssetLink(input: string, mimeType?: string | null): AssetLink {
  const url = parseWebUrl(input);
  if (!url) return { kind: "link", source: "", driveFileId: null, viewer: null };
  const host = url.hostname.toLowerCase().replace(/^www\./, "");

  const hosted =
    host === "drive.google.com"
      ? driveLink(url, mimeType)
      : host === "docs.google.com"
        ? editorLink(url)
        : host === "youtube.com" || host === "m.youtube.com" || host === "youtu.be"
          ? youtubeLink(url, host)
          : host === "claude.ai"
            ? artifactLink(url)
            : null;
  if (hosted) return hosted;

  const source = host === "drive.google.com" ? "Google Drive" : host === "docs.google.com" ? "Google Docs" : host;
  const isGoogle = host.endsWith("google.com");
  const extension = url.pathname.match(/\.([a-z0-9]+)$/i)?.[1].toLowerCase() ?? "";
  const kind = isGoogle ? null : EXTENSION_KINDS[extension];
  if (!kind) return { kind: "link", source, driveFileId: null, viewer: null };
  return { kind, source, driveFileId: null, viewer: { type: kind === "pdf" ? "frame" : kind, src: url.toString() } };
}

const KIND_LABELS: Record<AssetKind, string> = {
  image: "Image",
  video: "Video",
  pdf: "PDF",
  doc: "Doc",
  sheet: "Sheet",
  slides: "Slides",
  folder: "Folder",
  file: "File",
  artifact: "Artifact",
  link: "Link",
};

export function assetKindLabel(kind: AssetKind): string {
  return KIND_LABELS[kind];
}

export function fallbackAssetTitle(input: string): string {
  const url = parseWebUrl(input);
  if (!url) return "Untitled link";
  const link = describeAssetLink(input);
  if (link.viewer?.src === url.toString()) {
    const file = url.pathname.split("/").filter(Boolean).at(-1);
    if (file) {
      try {
        return decodeURIComponent(file);
      } catch {
        return file;
      }
    }
  }
  if (link.kind === "link") return link.source;
  return `Untitled ${link.source} ${KIND_LABELS[link.kind].toLowerCase()}`;
}
