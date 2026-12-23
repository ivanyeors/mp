"use client";

import { useRouter } from "next/navigation";
import ShopError from "./error";

const NO_DETAIL = new Error("");

export function ShopUnavailable() {
  const router = useRouter();
  return <ShopError error={NO_DETAIL} reset={() => router.refresh()} />;
}
