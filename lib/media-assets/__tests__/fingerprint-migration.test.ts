import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync(
  new URL("../../../supabase/migrations/20261205100000_media_asset_fingerprints.sql", import.meta.url),
  "utf8",
);
const code = sql
  .split("\n")
  .map((line) => line.replace(/--.*$/, ""))
  .join("\n")
  .toLowerCase()
  .replace(/\s+/g, " ");
const statements = code.split(";").map((s) => s.trim()).filter(Boolean);

describe("media asset fingerprints migration", () => {
  it("is additive only: no drop, truncate, delete, update, rename, type change or new not-null", () => {
    expect(code).not.toMatch(/\bdrop\b/);
    expect(code).not.toMatch(/\btruncate\b/);
    expect(code).not.toMatch(/\bdelete\b/);
    expect(code).not.toMatch(/\bupdate\b/);
    expect(code).not.toMatch(/\brename\b/);
    expect(code).not.toMatch(/\btype\b/);
    expect(code).not.toMatch(/(?<!\bis )\bnot null\b/);
    for (const statement of statements) {
      expect(statement).toMatch(/^(alter table public\.media_assets add column if not exists|create index if not exists)\b/);
    }
  });

  it("adds the three nullable columns with their format checks", () => {
    expect(code).toContain(
      "add column if not exists content_sha256 text constraint media_assets_content_sha256_check check (content_sha256 ~ '^[0-9a-f]{64}$')",
    );
    expect(code).toContain(
      "add column if not exists dhash text constraint media_assets_dhash_check check (dhash ~ '^[0-9a-f]{16}$')",
    );
    expect(code).toContain("add column if not exists fingerprinted_at timestamptz");
  });

  it("indexes content_sha256 where set, without making it unique", () => {
    expect(code).toContain(
      "create index if not exists idx_media_assets_content_sha256 on public.media_assets (content_sha256) where content_sha256 is not null",
    );
    expect(code).not.toMatch(/\bunique\b/);
  });
});
