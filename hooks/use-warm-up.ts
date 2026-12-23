"use client";

import { useEffect } from "react";
import { warmUp } from "@/lib/warm-up";

export function useWarmUp(load: () => Promise<unknown>, wanted = true) {
  useEffect(() => {
    if (wanted) warmUp(load);
  }, [load, wanted]);
}
