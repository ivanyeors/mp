"use client";

import { useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useCart } from "@/lib/shop/cart-context";
import { loadCartBody } from "@/lib/shop/cart-parts";
import { getLocaleOrDefault } from "@/lib/i18n/routing";
import { Popover, PopoverTrigger } from "@/components/ui/popover";
import { useWarmUp } from "@/hooks/use-warm-up";

const CartPopoverBody = dynamic(loadCartBody, { ssr: false });

interface CartPopoverProps {
  trigger: ReactNode;
}

export function CartPopover({ trigger }: CartPopoverProps) {
  const locale = getLocaleOrDefault(usePathname() ?? "/");
  const { isOpen, toggleCart } = useCart();
  const [opened, setOpened] = useState(isOpen);
  if (isOpen && !opened) setOpened(true);
  useWarmUp(loadCartBody);

  return (
    <Popover open={isOpen} onOpenChange={toggleCart}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      {opened ? <CartPopoverBody locale={locale} /> : null}
    </Popover>
  );
}
