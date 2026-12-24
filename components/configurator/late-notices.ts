import { toast } from "sonner";

import type { Stuck } from "@/lib/late-parts";
import { STUCK_TEXT } from "@/components/configurator/late-wait";
import { cn } from "@/lib/utils";

const STUCK_ID = "late-parts-stuck";

// ponytail: what useReloadOnBackCache does for a hydrated page
function reloadIfKept(event: PageTransitionEvent) {
  if (event.persisted) window.location.reload();
}

// ponytail: plain DOM, because a page stuck while it hydrates has no Toaster yet; a Suspense boundary would give it one but shows every return about 300 ms later
function stuckNotice({ tryAgain, arrived }: Stuck): HTMLElement {
  const notice = document.createElement("div");
  notice.id = STUCK_ID;
  notice.setAttribute("role", "alert");
  notice.className = cn(
    "fixed inset-x-3 top-[calc(var(--safe-top)+0.75rem)] z-[1000] flex items-center gap-3 rounded-lg border bg-background p-4 text-sm text-foreground shadow-lg",
    "md:left-auto md:right-6 md:top-6 md:w-96",
  );
  const text = document.createElement("p");
  text.className = "flex-1";
  text.textContent = STUCK_TEXT;
  const again = document.createElement("button");
  again.type = "button";
  again.className =
    "min-h-11 shrink-0 cursor-pointer rounded-button bg-primary px-4 font-medium text-primary-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-default disabled:opacity-50";
  again.textContent = "Try again";
  notice.append(text, again);
  const onPress = (event: MouseEvent) => {
    if (event.target !== again) return;
    window.removeEventListener("click", onPress, true);
    again.disabled = true;
    again.textContent = "Trying…";
    tryAgain();
  };
  // ponytail: on window, before React's own listener on the document, which stops every click until the page has hydrated
  window.addEventListener("click", onPress, true);
  window.addEventListener("pageshow", reloadIfKept);
  void arrived.then(() => {
    window.removeEventListener("click", onPress, true);
    window.removeEventListener("pageshow", reloadIfKept);
    notice.remove();
  });
  return notice;
}

export const reviewNotices = {
  pressFailed: () => void toast.error("Couldn't load the next step. Check your connection, then try again."),
  pageStuck(stuck: Stuck) {
    const shown = document.getElementById(STUCK_ID);
    const notice = stuckNotice(stuck);
    if (shown) shown.replaceWith(notice);
    else document.body.append(notice);
  },
};
