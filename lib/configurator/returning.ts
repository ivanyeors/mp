import { isHoldCancelledQuery } from "@/lib/configurator/hold-cancel-draft";
import { opensPairedBolster, opensPairedDetails } from "@/lib/configurator/paired-handoff";

type PageQuery = Record<string, string | string[] | undefined>;

function asSearch(query: PageQuery): string {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    for (const one of [value ?? []].flat()) params.append(name, one);
  }
  return params.toString();
}

export function returnsToPillow(query: PageQuery): boolean {
  const search = asSearch(query);
  return isHoldCancelledQuery(search) || opensPairedDetails(search);
}

export function returnsToBolster(query: PageQuery): boolean {
  const search = asSearch(query);
  return isHoldCancelledQuery(search) || opensPairedBolster(search);
}
