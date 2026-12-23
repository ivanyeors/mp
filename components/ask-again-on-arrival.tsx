"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";

import { takeArrivalByLink } from "@/lib/routing/followed-link";

export const SERVER_KEEPS_FAILURE_MS = 1200;

async function pageIsThereNow(): Promise<boolean> {
  const answer = await fetch(window.location.href, { method: "HEAD" }).catch(() => null);
  return answer?.ok === true;
}

const loadDocument = () => window.location.reload();

export function AskAgainOnArrival({ notFoundPage = false, reload = loadDocument }: { notFoundPage?: boolean; reload?: () => void }) {
  const router = useRouter();
  const whileShown = useCallback(
    (shown: HTMLElement | null) => {
      if (!shown) return;
      let left = false;
      const askAgain = async () => {
        if (!(await pageIsThereNow()) || left) return;
        if (notFoundPage) reload();
        else router.refresh();
      };
      const again = takeArrivalByLink() ? window.setTimeout(() => void askAgain(), SERVER_KEEPS_FAILURE_MS) : undefined;
      return () => {
        left = true;
        window.clearTimeout(again);
        router.refresh();
      };
    },
    [router, notFoundPage, reload],
  );
  return <span hidden ref={whileShown} />;
}
