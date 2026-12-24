import { ShopResults } from "./shop-results";

export default async function ShopPage({ params }: { params: Promise<{ lang: string }> }) {
  return <ShopResults lang={(await params).lang} sp={{}} />;
}
