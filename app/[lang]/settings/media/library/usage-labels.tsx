import { Image as ImageIcon, LayoutDashboard, Mail, Newspaper } from "lucide-react";

export function UsageIcon({ type }: { type: string }) {
  switch (type) {
    case "blog_featured":
    case "blog_inline":
      return <Newspaper className="h-3.5 w-3.5 shrink-0" aria-hidden />;
    case "landing_slot":
    case "landing_section":
    case "slide_in_section":
    case "partners_page":
    case "slide_media":
      return <LayoutDashboard className="h-3.5 w-3.5 shrink-0" aria-hidden />;
    case "email_campaign":
      return <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden />;
    default:
      return <ImageIcon className="h-3.5 w-3.5 shrink-0" aria-hidden />;
  }
}

const USAGE_TYPE_LABEL: Record<string, string> = {
  blog_featured: "Featured in",
  blog_inline: "Inline in",
  landing_slot: "Landing page",
  landing_section: "Page builder",
  slide_in_section: "Sub page",
  product_image: "Product",
  product_variant: "Variant",
  category: "Category",
  partner: "Partner",
  partners_page: "Partners page",
  item_overlay: "Item overlay",
  item_image: "Item image",
  slide_media: "Product slide",
  email_campaign: "Email campaign",
};

export function usageTypeLabel(type: string): string {
  return USAGE_TYPE_LABEL[type] ?? type;
}
