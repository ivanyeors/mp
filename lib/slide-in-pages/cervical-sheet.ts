const OPEN_CERVICAL_NECK_SUPPORT_EVENT = "mpillow:open-cervical-neck-support";

let mountedSheets = 0;
let pendingOpen = false;
const hosts = new Set<() => void>();

export function requestCervicalNeckSupportSheet() {
  if (typeof window === "undefined") return;
  if (mountedSheets === 0) {
    pendingOpen = true;
    for (const mount of hosts) mount();
    return;
  }
  window.dispatchEvent(new Event(OPEN_CERVICAL_NECK_SUPPORT_EVENT));
}

export function hostCervicalNeckSupportSheet(mount: () => void): () => void {
  hosts.add(mount);
  if (pendingOpen) mount();
  return () => {
    hosts.delete(mount);
  };
}

export function onCervicalNeckSupportRequest(open: () => void): () => void {
  window.addEventListener(OPEN_CERVICAL_NECK_SUPPORT_EVENT, open);
  mountedSheets += 1;
  if (pendingOpen) {
    pendingOpen = false;
    open();
  }
  return () => {
    mountedSheets -= 1;
    window.removeEventListener(OPEN_CERVICAL_NECK_SUPPORT_EVENT, open);
  };
}
