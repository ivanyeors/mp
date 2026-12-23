"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { useCart } from "@/lib/shop/cart-context";
import { getLocaleOrDefault } from "@/lib/i18n/routing";
import { Popover, PopoverTrigger } from "@/components/ui/popover";
import { persistently } from "@/lib/persistent-load";
import { useLazyPart } from "@/hooks/use-lazy-part";

const loadBody = persistently(() => import("@/components/shop/cart-popover-body"));

interface CartPopoverProps {
  trigger: ReactNode;
}

export function CartPopover({ trigger }: CartPopoverProps) {
  const locale = getLocaleOrDefault(usePathname() ?? "/");
  const { isOpen, itemCount, toggleCart } = useCart();
  const body = useLazyPart(loadBody, isOpen, itemCount);

  const onOpenChange = (open: boolean) => {
    if (open) void loadBody();
    toggleCart(open);
  };

  return (
    <Popover open={isOpen && body !== null} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      {body ? <body.CartPopoverBody locale={locale} /> : null}
    </Popover>
  );
}
