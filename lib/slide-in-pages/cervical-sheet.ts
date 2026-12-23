const OPEN_CERVICAL_NECK_SUPPORT_EVENT = "mpillow:open-cervical-neck-support";

let mountedSheets = 0;
type Mount = (openOnMount: () => void) => void;

let askedBeforeHost = false;
let pendingOpen = false;
const hosts = new Set<Mount>();
const openOnMount = () => {
  pendingOpen = true;
};

export function requestCervicalNeckSupportSheet() {
  if (typeof window === "undefined") return;
  if (mountedSheets === 0) {
    askedBeforeHost = hosts.size === 0;
    for (const mount of hosts) mount(openOnMount);
    return;
  }
  window.dispatchEvent(new Event(OPEN_CERVICAL_NECK_SUPPORT_EVENT));
}

export function hostCervicalNeckSupportSheet(mount: Mount): () => void {
  hosts.add(mount);
  if (askedBeforeHost) {
    askedBeforeHost = false;
    mount(openOnMount);
  }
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
