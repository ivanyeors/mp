import { describe, expect, it } from "vitest";
import {
  MAX_UPLOADING,
  clearFinished,
  dismiss,
  enqueue,
  keepExisting,
  markHashed,
  nextToHash,
  notImagesMessage,
  queueCounts,
  queueHeading,
  retry,
  settle,
  splitImages,
  startUploads,
  uploadAnyway,
  type UploadItem,
} from "../upload-queue";

const asset = (id: string, name = `${id}.webp`) => ({ id, name, hosted_url: `https://cdn.test/${id}.webp`, created_at: "2026-12-05T00:00:00Z" });
const file = (name: string, type = "image/png") => new File([name], name, { type });
const queued = (n: number) =>
  enqueue(
    [],
    Array.from({ length: n }, (_, i) => ({ id: `u${i + 1}`, file: file(`photo-${i + 1}.png`), folderId: "f-campaign" })),
  );
const hashAll = (items: UploadItem[]) => items.reduce((acc, item) => markHashed(acc, item.id, "a".repeat(64)), items);
const statuses = (items: UploadItem[]) => items.map((item) => item.status);
const uploadingCount = (items: UploadItem[]) => items.filter((item) => item.status === "uploading").length;

describe("upload queue", () => {
  it("starts every file in hashing, carrying the folder it was added to", () => {
    const items = queued(2);
    expect(statuses(items)).toEqual(["hashing", "hashing"]);
    expect(items.map((item) => [item.name, item.folderId])).toEqual([
      ["photo-1.png", "f-campaign"],
      ["photo-2.png", "f-campaign"],
    ]);
    expect(nextToHash(items)?.id).toBe("u1");
    expect(nextToHash(markHashed(items, "u1", "a".repeat(64)))?.id).toBe("u2");
  });

  it("uploads at most three at a time, starting the next as one finishes", () => {
    expect(MAX_UPLOADING).toBe(3);
    let items = hashAll(queued(8));

    let step = startUploads(items);
    items = step.items;
    expect(step.started.map((s) => s.id)).toEqual(["u1", "u2", "u3"]);
    expect(uploadingCount(items)).toBe(3);

    step = startUploads(items);
    expect(step.started).toEqual([]);
    expect(step.items).toBe(items);

    items = settle(items, "u2", { kind: "uploaded", asset: asset("a2") });
    items = settle(items, "u3", { kind: "failed", error: "Couldn't upload photo-3.png." });
    step = startUploads(items);
    items = step.items;
    expect(step.started.map((s) => s.id)).toEqual(["u4", "u5"]);
    expect(uploadingCount(items)).toBe(3);
  });

  it("never starts a file whose hash isn't known yet", () => {
    const items = markHashed(queued(3), "u2", "b".repeat(64));
    const { started } = startUploads(items);
    expect(started.map((s) => s.id)).toEqual(["u2"]);
    expect(started[0].sha256).toBe("b".repeat(64));
  });

  it("moves a failed file back to hashing on retry, forgetting its error and hash", () => {
    let items = startUploads(hashAll(queued(1))).items;
    items = settle(items, "u1", { kind: "failed", error: "Couldn't upload photo-1.png." });
    expect(items[0]).toMatchObject({ status: "failed", error: "Couldn't upload photo-1.png." });

    items = retry(items, "u1");
    expect(items[0]).toMatchObject({ status: "hashing", hashed: false, sha256: null, error: null, progress: 0 });
    expect(nextToHash(items)?.id).toBe("u1");
  });

  it("only retries a failed file", () => {
    const items = startUploads(hashAll(queued(1))).items;
    expect(retry(items, "u1")).toBe(items);
  });

  it("counts files per state, and tells uploaded apart from already in the library", () => {
    let items = startUploads(hashAll(queued(6))).items;
    items = settle(items, "u1", { kind: "uploaded", asset: asset("a1") });
    items = settle(items, "u2", { kind: "duplicate", existing: asset("old", "Hero.webp"), error: "dup" });
    items = settle(items, "u3", { kind: "failed", error: "nope" });
    items = startUploads(items).items;

    expect(queueCounts(items)).toEqual({
      hashing: 0,
      uploading: 3,
      done: 1,
      duplicate: 1,
      failed: 1,
      total: 6,
      uploaded: 1,
      alreadyInLibrary: 1,
    });
  });

  it("keeps the existing file without counting it as uploaded", () => {
    let items = startUploads(hashAll(queued(1))).items;
    items = settle(items, "u1", { kind: "duplicate", existing: asset("old", "Hero.webp"), error: "dup" });
    items = keepExisting(items, "u1");
    expect(items[0]).toMatchObject({ status: "done", usedExisting: true, asset: { id: "old" } });
    expect(queueCounts(items)).toMatchObject({ done: 1, uploaded: 0, alreadyInLibrary: 1 });
    expect(queueHeading(items)).toBe("1 already in library");
  });

  it("uploads a duplicate anyway with allow_duplicate, reusing its hash", () => {
    let items = startUploads(hashAll(queued(1))).items;
    items = settle(items, "u1", { kind: "duplicate", existing: asset("old"), error: "dup" });
    items = uploadAnyway(items, "u1");
    expect(items[0]).toMatchObject({ status: "hashing", hashed: true, allowDuplicate: true, asset: null });
    expect(startUploads(items).started[0]).toMatchObject({ id: "u1", allowDuplicate: true, sha256: "a".repeat(64) });
  });

  const settleAll = (start: UploadItem[]) => {
    let items = start;
    for (const id of ["u1", "u2", "u3", "u4", "u5", "u6", "u7", "u8"]) {
      items = startUploads(items).items;
      const outcome =
        id === "u7"
          ? ({ kind: "duplicate", existing: asset("old"), error: "dup" } as const)
          : id === "u8"
            ? ({ kind: "failed", error: "nope" } as const)
            : ({ kind: "uploaded", asset: asset(id) } as const);
      items = settle(items, id, outcome);
    }
    return items;
  };

  it("heads the panel with how many have finished while any is in flight", () => {
    expect(queueHeading(queued(8))).toBe("Uploading · 0 of 8 finished");
    expect(queueHeading(startUploads(hashAll(queued(8))).items)).toBe("Uploading · 0 of 8 finished");

    let mixed = startUploads(hashAll(queued(4))).items;
    mixed = settle(mixed, "u1", { kind: "uploaded", asset: asset("a1") });
    mixed = settle(mixed, "u3", { kind: "duplicate", existing: asset("old"), error: "dup" });
    mixed = settle(mixed, "u2", { kind: "failed", error: "nope" });
    mixed = startUploads(mixed).items;
    expect(queueCounts(mixed)).toMatchObject({ done: 1, uploading: 1, duplicate: 1, failed: 1 });
    expect(queueHeading(mixed)).toBe("Uploading · 3 of 4 finished");

    let twoHashing = startUploads(markHashed(markHashed(queued(4), "u1", "a".repeat(64)), "u2", "b".repeat(64))).items;
    twoHashing = settle(twoHashing, "u1", { kind: "uploaded", asset: asset("a1") });
    twoHashing = settle(twoHashing, "u2", { kind: "uploaded", asset: asset("a2") });
    expect(queueCounts(twoHashing)).toMatchObject({ hashing: 2, uploading: 0, done: 2 });
    expect(queueHeading(twoHashing)).toBe("Uploading · 2 of 4 finished");

    expect(queueHeading(retry(settleAll(hashAll(queued(8))), "u8"))).toBe("Uploading · 7 of 8 finished");
  });

  it("sums up once nothing is in flight", () => {
    expect(queueHeading(settleAll(hashAll(queued(8))))).toBe("6 uploaded · 1 already in library · 1 failed");
  });

  it("dismisses and clears only finished files", () => {
    let items = startUploads(hashAll(queued(5))).items;
    items = settle(items, "u1", { kind: "uploaded", asset: asset("a1") });
    items = settle(items, "u2", { kind: "failed", error: "nope" });

    expect(dismiss(items, "u3")).toBe(items);
    expect(dismiss(items, "u2").map((i) => i.id)).toEqual(["u1", "u3", "u4", "u5"]);
    expect(clearFinished(items).map((i) => i.id)).toEqual(["u3", "u4", "u5"]);
  });
});

describe("dropped and pasted files", () => {
  it("keeps the images and counts the rest", () => {
    const { images, skipped } = splitImages([file("a.png"), file("brief.pdf", "application/pdf"), file("b.heic", "image/heic")]);
    expect(images.map((f) => f.name)).toEqual(["a.png", "b.heic"]);
    expect(skipped).toBe(1);
    expect(notImagesMessage(1)).toBe("1 file wasn't an image, so it wasn't added.");
    expect(notImagesMessage(3)).toBe("3 files weren't images, so they weren't added.");
  });
});
