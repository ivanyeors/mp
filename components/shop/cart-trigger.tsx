"use client";

import { forwardRef, type ComponentPropsWithoutRef } from "react";
import { ShoppingBag } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { CartBadge } from "@/components/shop/cart-badge";
import { useCart } from "@/lib/shop/cart-context";
import { DEFAULT_LOCALE } from "@/lib/i18n/locales";
import { getLocaleFromPathname, withLocale } from "@/lib/i18n/routing";
import { useIsMobile } from "@/hooks/use-mobile";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface CartTriggerProps extends ComponentPropsWithoutRef<"button"> {
  iconClassName?: string;
  badgeClassName?: string;
  suppressOpen?: boolean;
}

export const CartTrigger = forwardRef<HTMLButtonElement, CartTriggerProps>(
  function CartTrigger(
    {
      className,
      iconClassName,
      badgeClassName,
      suppressOpen,
      onClick,
      children,
      ...rest
    },
    ref
  ) {
    const router = useRouter();
    const pathname = usePathname() ?? "/";
    const locale = getLocaleFromPathname(pathname) ?? DEFAULT_LOCALE;
    const isMobile = useIsMobile();
    const { itemCount, toggleCart, hydrated } = useCart();

    function handleClick(event: React.MouseEvent<HTMLButtonElement>) {
      onClick?.(event);
      if (suppressOpen || event.defaultPrevented) return;

      if (isMobile) {
        router.push(withLocale("/shop/cart", locale));
      } else {
        toggleCart(true);
      }
    }

    if (children) {
      return (
        <button {...rest} ref={ref} type="button" onClick={handleClick} className={className}>
          {children}
        </button>
      );
    }

    return (
      <button
        {...rest}
        ref={ref}
        type="button"
        className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "relative overflow-visible", className)}
        aria-label={`Shopping cart${hydrated && itemCount > 0 ? `, ${itemCount} items` : ""}`}
        onClick={handleClick}
      >
        <ShoppingBag className={cn("size-5", iconClassName)} />
        <CartBadge
          count={hydrated ? itemCount : 0}
          className={cn(
            "absolute -top-1 -right-1 z-10 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground",
            badgeClassName
          )}
        />
      </button>
    );
  }
);
