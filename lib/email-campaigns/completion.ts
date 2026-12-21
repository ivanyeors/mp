import { formatAdminDateMY } from "@/lib/format/admin-date";
import { RESULT_WINDOW_DAYS, type CampaignResults } from "./results";
import type { Campaign } from "./rules";
import type { CampaignStats } from "./store";

export type CampaignPhase = "draft" | "sending" | "measuring" | "final";

export interface FinalResults {
  finalAt: string;
  countedAt: string;
  stats: CampaignStats;
  results: CampaignResults;
}

export interface Completion {
  completedAt: string;
  resultsFinalAt: string | null;
  final: Pick<FinalResults, "finalAt" | "countedAt"> | null;
}

export const COMPLETED_REFUSAL = "This campaign is completed: it sends no more. Duplicate it to send it again.";

export function campaignPhase(c: Pick<Campaign, "lockedAt" | "completedAt">, final: boolean): CampaignPhase {
  if (!c.lockedAt) return "draft";
  if (!c.completedAt) return "sending";
  return final ? "final" : "measuring";
}

export function completeBlocker(c: Pick<Campaign, "lockedAt" | "archivedAt" | "completedAt">): string | null {
  if (c.archivedAt) return "This campaign is archived.";
  if (c.completedAt) return "This campaign is already completed.";
  if (!c.lockedAt) return "A draft has sent nothing, so there is nothing to measure: archive it instead.";
  return null;
}

export function completionOf(
  c: Pick<Campaign, "completedAt">,
  stats: Pick<CampaignStats, "resultsFinalAt"> | null,
  final: Pick<FinalResults, "finalAt" | "countedAt"> | null,
): Completion | null {
  if (!c.completedAt) return null;
  return { completedAt: c.completedAt, resultsFinalAt: stats?.resultsFinalAt ?? null, final };
}

const date = (iso: string | null | undefined) => formatAdminDateMY(iso);

export function completedBadge(completion: Completion | null): string | null {
  if (!completion) return null;
  return completion.final ? "Completed · final" : "Completed · measuring";
}

export function resultsStateLine(completion: Completion, now: Date): string {
  if (completion.final) return `Final results, closed ${date(completion.final.finalAt)}`;
  const at = completion.resultsFinalAt;
  if (at && Date.parse(at) > now.getTime()) return `Measuring until ${date(at)}`;
  return at ? `Results closed ${date(at)}` : "Measuring";
}

export function resultsStateText(completion: Completion | null, now: Date): string {
  if (!completion) {
    return "Still sending: these numbers grow with every wave. Complete the campaign when it is done, and they close " +
      `${RESULT_WINDOW_DAYS} days after its last email.`;
  }
  if (completion.final) {
    return `These are its final results: they closed on ${date(completion.final.finalAt)}, when it was completed and ` +
      `${RESULT_WINDOW_DAYS} days had passed since its last email. A refund, click or unsubscribe since then does not change them.`;
  }
  const at = completion.resultsFinalAt;
  if (at && Date.parse(at) > now.getTime()) {
    return `Completed on ${date(completion.completedAt)}: it sends no more. Purchases still count until ${date(at)}, ` +
      `${RESULT_WINDOW_DAYS} days after its last email. Then these become its final results.`;
  }
  return `Completed on ${date(completion.completedAt)}. Its results closed on ${date(at)}, but the final numbers could not be ` +
    "written yet: reload to try again.";
}

export function completeConsequences(p: {
  name: string;
  handed: number;
  keepsSending: boolean;
  lastSentAt: string | null;
  now: Date;
}): string[] {
  const closes = p.lastSentAt ? new Date(Date.parse(p.lastSentAt) + RESULT_WINDOW_DAYS * 86_400_000) : p.now;
  const at = closes.getTime() > p.now.getTime() ? closes.toISOString() : p.now.toISOString();
  return [
    `Nobody else is sent “${p.name}”: no more waves, and no retry of a failed send.`,
    ...(p.keepsSending ? ["Keep sending stops, and so does the holdout. People held out stay held out."] : []),
    p.handed > 0
      ? `Its results keep counting purchases until ${date(at)}, ${RESULT_WINDOW_DAYS} days after its last email, then they are final and stop changing.`
      : "Nobody was sent it, so its results are final at once.",
    "This can't be undone. To send the same email again, duplicate it.",
  ];
}
