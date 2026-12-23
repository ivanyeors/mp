"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { useCart } from "@/lib/shop/cart-context";
import { getLocaleOrDefault } from "@/lib/i18n/routing";
import { Popover, PopoverTrigger } from "@/components/ui/popover";
import { persistently } from "@/lib/persistent-load";
import { warmUp } from "@/lib/warm-up";

const loadBody = persistently(() => import("@/components/shop/cart-popover-body"));

const loadBodyNow = (changed: () => void) => {
  void loadBody().then(changed);
  return () => undefined;
};
const loadBodyWhenQuiet = (changed: () => void) => {
  warmUp(() => loadBody().then(changed));
  return () => undefined;
};

interface CartPopoverProps {
  trigger: ReactNode;
}

export function CartPopover({ trigger }: CartPopoverProps) {
  const locale = getLocaleOrDefault(usePathname() ?? "/");
  const { isOpen, toggleCart } = useCart();
  const body = useSyncExternalStore(
    isOpen ? loadBodyNow : loadBodyWhenQuiet,
    () => loadBody.value,
    () => undefined,
  );

  const onOpenChange = (open: boolean) => {
    if (open) void loadBody();
    toggleCart(open);
  };

  return (
    <Popover open={isOpen && body !== undefined} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      {body ? <body.CartPopoverBody locale={locale} /> : null}
    </Popover>
  );
}
