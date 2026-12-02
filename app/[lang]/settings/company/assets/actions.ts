"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertAdmin } from "@/lib/auth/admin";
import {
  CompanyAssetName,
  NewCompanyAsset,
  askDrive,
  companyAssetRow,
  deleteCompanyAsset,
  insertCompanyAsset,
  renameCompanyAsset,
} from "@/lib/company-assets/store";

export type AssetActionResult = { ok: true } | { ok: false; error: string };

const firstIssue = (error: z.ZodError) => error.issues[0]?.message ?? "That could not be saved.";

function saved(): AssetActionResult {
  revalidatePath("/[lang]/settings/company/assets", "page");
  return { ok: true };
}

export async function addAsset(input: { url: string; title: string }): Promise<AssetActionResult> {
  const admin = await assertAdmin("company-assets");
  const parsed = NewCompanyAsset.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  await insertCompanyAsset(await companyAssetRow(parsed.data, admin.email, askDrive));
  return saved();
}

export async function renameAsset(input: { id: string; title: string }): Promise<AssetActionResult> {
  await assertAdmin("company-assets");
  const parsed = CompanyAssetName.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) };
  await renameCompanyAsset(parsed.data.id, parsed.data.title);
  return saved();
}

export async function removeAsset(id: string): Promise<AssetActionResult> {
  await assertAdmin("company-assets");
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return { ok: false, error: "That link no longer exists." };
  await deleteCompanyAsset(parsed.data);
  return saved();
}
