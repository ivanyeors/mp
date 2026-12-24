import { getProducts } from "@/lib/ecommerce/products";
import { ProductDetail } from "./product-detail";

export async function generateStaticParams() {
  try {
    const { products } = await getProducts({ status: "active", shopCatalogOnly: false, limit: 100 });
    return products.map(({ slug }) => ({ slug }));
  } catch {
    return [];
  }
}

export default function ProductDetailPage({ params }: { params: Promise<{ lang: string; slug: string }> }) {
  return <ProductDetail params={params} />;
}
