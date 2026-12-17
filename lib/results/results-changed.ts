export const RESULTS_CHANGED_EVENT = "mp:results-changed";

let version = 0;

export function announceResultsChanged(): void {
  version += 1;
  window.dispatchEvent(new Event(RESULTS_CHANGED_EVENT));
}

export function subscribeResultsChanged(onChange: () => void): () => void {
  window.addEventListener(RESULTS_CHANGED_EVENT, onChange);
  return () => window.removeEventListener(RESULTS_CHANGED_EVENT, onChange);
}

export function resultsChangedVersion(): number {
  return version;
}
