import { NextResponse } from "next/server";
import { z } from "zod";
import { getAdminContext } from "@/lib/auth/admin";
import {
  assertUploadAllowed,
  configUploadSession,
  deleteConfigUpload,
  listConfigUploads,
  saveConfigUpload,
  sessionWaitsForPayment,
  UploadRefusedError,
} from "@/lib/config-upload";

export const runtime = "nodejs";

const uuid = z.string().uuid();

const waitingForPayment = () =>
  NextResponse.json(
    { error: "This customisation has an order waiting for payment, so its photos can't change. Start a new customisation." },
    { status: 409 },
  );

function unauthorized() {
  return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
}

export async function GET(req: Request) {
  if (!(await getAdminContext())) return unauthorized();
  const parsed = uuid.safeParse(new URL(req.url).searchParams.get("sessionId") ?? "");
  if (!parsed.success) return NextResponse.json({ error: "Invalid sessionId" }, { status: 400 });
  const images = await listConfigUploads(parsed.data);
  return NextResponse.json({ ok: true, images });
}

export async function POST(req: Request) {
  if (!(await getAdminContext())) return unauthorized();

  const form = await req.formData().catch(() => null);
  const parsed = uuid.safeParse(typeof form?.get("sessionId") === "string" ? form!.get("sessionId") : "");
  if (!parsed.success) return NextResponse.json({ error: "Invalid sessionId" }, { status: 400 });
  const file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Missing file" }, { status: 400 });

  try {
    if (await sessionWaitsForPayment(parsed.data)) return waitingForPayment();
    const existing = await listConfigUploads(parsed.data);
    assertUploadAllowed(existing.length, file.size, file.type);
    const bytes = Buffer.from(await file.arrayBuffer());
    const image = await saveConfigUpload({ sessionId: parsed.data, bytes, originalName: file.name });
    return NextResponse.json({ ok: true, image });
  } catch (e) {
    if (e instanceof UploadRefusedError) {
      return NextResponse.json({ error: e.message }, { status: 422 });
    }
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  if (!(await getAdminContext())) return unauthorized();
  const parsed = uuid.safeParse(new URL(req.url).searchParams.get("id") ?? "");
  if (!parsed.success) return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  const sessionId = await configUploadSession(parsed.data);
  if (sessionId && (await sessionWaitsForPayment(sessionId))) return waitingForPayment();
  await deleteConfigUpload(parsed.data);
  return NextResponse.json({ ok: true });
}
