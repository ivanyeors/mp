import {
  countImagesToFingerprint,
  listImagesToFingerprint,
  recordFingerprint,
} from "@/lib/media-assets";
import { fetchHosted } from "@/lib/media-assets/email-renditions";
import { dhashOrNull } from "@/lib/media-assets/fingerprint";

export const FINGERPRINT_SCAN_BATCH = 25;

export type FingerprintScanResult = { scanned: number; remaining: number };

export async function scanFingerprints({
  fetchMaster = fetchHosted,
}: { fetchMaster?: (url: string) => Promise<Buffer> } = {}): Promise<FingerprintScanResult> {
  const batch = await listImagesToFingerprint(FINGERPRINT_SCAN_BATCH);
  for (const asset of batch) {
    const bytes = await fetchMaster(asset.hosted_url).catch(() => null);
    await recordFingerprint(asset.id, bytes ? await dhashOrNull(bytes) : null);
  }
  return { scanned: batch.length, remaining: await countImagesToFingerprint() };
}
