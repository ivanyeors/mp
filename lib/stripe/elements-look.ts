import type { Appearance, StripeCheckoutElementsSdkOptions } from "@stripe/stripe-js";

export const ELEMENTS_FONTS: StripeCheckoutElementsSdkOptions["elementsOptions"] = {
  fonts: [{ cssSrc: "https://fonts.googleapis.com/css2?family=Figtree:wght@400;500;600&display=swap" }],
};

export function elementsAppearance(dark: boolean): Appearance {
  return {
    theme: dark ? "night" : "stripe",
    variables: {
      fontFamily: "Figtree, ui-sans-serif, system-ui, sans-serif",
      borderRadius: "10px",
      colorPrimary: dark ? "#e5e5e5" : "#171717",
      colorBackground: dark ? "#0a0a0a" : "#ffffff",
      colorText: dark ? "#fafafa" : "#0a0a0a",
      colorDanger: dark ? "#ff6467" : "#e7000b",
    },
  };
}
