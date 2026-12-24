"use client";

import { failedPageMarker } from "@/lib/routing/failed-page";
import ShopError from "./error";

const NO_DETAIL = new Error("");

export function ShopUnavailable() {
  return (
    <div {...failedPageMarker("error")}>
      <ShopError error={NO_DETAIL} reset={() => {}} />
    </div>
  );
}
