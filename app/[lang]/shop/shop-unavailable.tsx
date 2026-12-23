"use client";

import { AskAgainOnArrival } from "@/components/ask-again-on-arrival";
import ShopError from "./error";

const NO_DETAIL = new Error("");

export function ShopUnavailable() {
  return (
    <>
      <AskAgainOnArrival />
      <ShopError error={NO_DETAIL} reset={() => {}} />
    </>
  );
}
