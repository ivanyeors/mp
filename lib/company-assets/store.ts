import { z } from "zod";
import { resolveUrl } from "@/lib/media-assets/drive";
import { supabaseAdmin } from "@/lib/supabase/server";
import { describeAssetLink, fallbackAssetTitle, parseWebUrl } from "./viewer";

export type CompanyAsset = {
  id: string;
  url: string;
  title: string;
  mime_type: string | null;
  added_by: string | null;
  created_at: string;
};

const COLUMNS = "id, url, title, mime_type, added_by, created_at";

const Title = z.string().trim().max(200, "Keep the name under 200 characters.");

export const NewCompanyAsset = z.object({
  url: z
    .string()
    .trim()
    .min(1, "Paste a link first.")
    .max(2000, "That link is too long to save.")
    .refine((value) => parseWebUrl(value) !== null, "That is not a web link. It should start with https://"),
  title: Title.optional().default(""),
});

export const CompanyAssetName = z.object({
  id: z.uuid(),
  title: Title.min(1, "Give it a name."),
});

export type DriveLookup = (url: string) => Promise<{ name: string; mimeType: string } | null>;

export const askDrive: DriveLookup = async (url) => {
  try {
    const file = await resolveUrl(url);
    return { name: file.name, mimeType: file.mimeType };
  } catch {
    return null;
  }
};

export async function companyAssetRow(
  input: z.infer<typeof NewCompanyAsset>,
  addedBy: string,
  lookup: DriveLookup,
): Promise<Omit<CompanyAsset, "id" | "created_at">> {
  const url = parseWebUrl(input.url)!.toString();
  const file = describeAssetLink(url).driveFileId ? await lookup(url) : null;
  return {
    url,
    title: (input.title || file?.name.trim() || fallbackAssetTitle(url)).slice(0, 200),
    mime_type: file?.mimeType ?? null,
    added_by: addedBy,
  };
}

export async function listCompanyAssets(): Promise<CompanyAsset[]> {
  const { data, error } = await supabaseAdmin()
    .from("company_assets")
    .select(COLUMNS)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Could not read company assets: ${error.message}`);
  return (data ?? []) as CompanyAsset[];
}

export async function insertCompanyAsset(row: Omit<CompanyAsset, "id" | "created_at">): Promise<void> {
  const { error } = await supabaseAdmin().from("company_assets").insert(row);
  if (error) throw new Error(`Could not save the link: ${error.message}`);
}

export async function renameCompanyAsset(id: string, title: string): Promise<void> {
  const { error } = await supabaseAdmin().from("company_assets").update({ title }).eq("id", id);
  if (error) throw new Error(`Could not rename the link: ${error.message}`);
}

export async function deleteCompanyAsset(id: string): Promise<void> {
  const { error } = await supabaseAdmin().from("company_assets").delete().eq("id", id);
  if (error) throw new Error(`Could not remove the link: ${error.message}`);
}
