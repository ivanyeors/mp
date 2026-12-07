const EARLIEST_TAKEN_AT = Date.UTC(2000, 0, 1);
const CLOCK_SLACK_MS = 24 * 60 * 60_000;
const DAY_MS = 24 * 60 * 60_000;

export function plausibleTakenAt(takenAt: string | null | undefined, receivedAt: Date): string | null {
  if (!takenAt) return null;
  const ms = Date.parse(takenAt);
  if (Number.isNaN(ms) || ms < EARLIEST_TAKEN_AT || ms > receivedAt.getTime() + CLOCK_SLACK_MS) return null;
  return new Date(ms).toISOString();
}

export function daysTakenBeforeUpload(takenAt: string | null, uploadedAt: string | null): number | null {
  if (!takenAt || !uploadedAt) return null;
  const gap = Date.parse(uploadedAt) - Date.parse(takenAt);
  if (Number.isNaN(gap) || gap < DAY_MS) return null;
  return Math.floor(gap / DAY_MS);
}
