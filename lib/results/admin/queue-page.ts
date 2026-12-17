import { listMpConfigResponses, type MpConfigResponsesListResult } from "./responses-list";
import { coversActionTabs, type QueueCounts } from "@/lib/results/queue-counts";

export const QUEUE_PAGE_SIZE = 200;

export async function listQueuePage(
  counts: QueueCounts | null,
  pageSize = QUEUE_PAGE_SIZE,
): Promise<MpConfigResponsesListResult> {
  const first = await listMpConfigResponses({ limit: String(pageSize), offset: "0" });
  if (first.status !== 200 || !counts) return first;
  const rows = [...first.body.rows];
  const total = first.body.count ?? rows.length;
  while (rows.length < total && !coversActionTabs(rows as never, counts)) {
    const next = await listMpConfigResponses({ limit: String(pageSize), offset: String(rows.length) });
    if (next.status !== 200) return next;
    if (next.body.rows.length === 0) break;
    rows.push(...next.body.rows);
  }
  return { status: 200, body: { ...first.body, rows } };
}
