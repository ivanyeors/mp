import { ProductDetail } from "../product-detail";

interface Props {
  params: Promise<{ lang: string; slug: string }>;
  searchParams: Promise<{ variant?: string | string[] }>;
}

export default async function ProductVariantPage({ params, searchParams }: Props) {
  const { variant } = await searchParams;
  return <ProductDetail params={params} initialVariantId={typeof variant === "string" ? variant : undefined} />;
}
