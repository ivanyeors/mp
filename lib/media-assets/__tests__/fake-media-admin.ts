import { vi } from "vitest";
import { fakeSupabaseAdmin, type FakeDb } from "@/lib/supabase/__tests__/fake-admin";

export const PUBLIC_MEDIA = "https://project.supabase.co/storage/v1/object/public/media/";

type Row = Record<string, unknown>;
const failure = (table: string) => ({
  data: null,
  error: { code: "23505", message: `duplicate key value violates unique constraint on ${table}` },
});

export function fakeMediaAdmin(
  db: FakeDb,
  opts: { failInsertOn?: string; failUpdateOn?: string; maxRows?: number } = {},
) {
  const base = fakeSupabaseAdmin(db, { maxRows: opts.maxRows });
  const storage = {
    upload: vi.fn(async (path: string) => ({ data: { path }, error: null })),
    remove: vi.fn(async (paths: string[]) => ({ data: paths, error: null })),
  };

  const client = {
    from(table: string) {
      const q = base.from(table);
      return Object.assign(q, {
        upsert(row: Row, upsertOpts?: { onConflict?: string }) {
          const key = upsertOpts?.onConflict ?? "id";
          const rows = (db[table] ??= []);
          const existing = rows.find((r) => r[key] === row[key]);
          if (existing) Object.assign(existing, row);
          else rows.push({ ...row });
          return Promise.resolve({ data: null, error: null });
        },
        ...(opts.failInsertOn === table
          ? { insert: () => ({ select: () => ({ single: async () => failure(table) }) }) }
          : {}),
        ...(opts.failUpdateOn === table
          ? { update: () => ({ eq: () => Promise.resolve(failure(table)) }) }
          : {}),
      });
    },
    storage: {
      from: () => ({
        upload: storage.upload,
        remove: storage.remove,
        getPublicUrl: (path: string) => ({ data: { publicUrl: `${PUBLIC_MEDIA}${path}` } }),
      }),
    },
  };
  return { client, storage };
}
