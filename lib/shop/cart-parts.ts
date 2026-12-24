import { persistently } from "@/lib/persistent-load";

export const loadCartButton = persistently(() => import("@/components/shop/cart-button").then((m) => m.CartButton));
export const loadCartBody = persistently(() =>
  import("@/components/shop/cart-popover-body").then((m) => m.CartPopoverBody),
);
export const CART_PARTS = [loadCartButton, loadCartBody];
export const cartCanShow = () => CART_PARTS.every((part) => part.value !== undefined);
