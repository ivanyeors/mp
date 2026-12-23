"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { useCart } from "@/lib/shop/cart-context";
import { getLocaleOrDefault } from "@/lib/i18n/routing";
import { Popover, PopoverTrigger } from "@/components/ui/popover";
import { useLazyPart } from "@/hooks/use-lazy-part";

const loadBody = () => import("@/components/shop/cart-popover-body");

interface CartPopoverProps {
  trigger: ReactNode;
}

export function CartPopover({ trigger }: CartPopoverProps) {
  const locale = getLocaleOrDefault(usePathname() ?? "/");
  const { isOpen, toggleCart } = useCart();
  const body = useLazyPart(loadBody, isOpen);

  return (
    <Popover open={isOpen && body !== null} onOpenChange={(open) => toggleCart(open)}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      {body ? <body.CartPopoverBody locale={locale} /> : null}
    </Popover>
  );
}
