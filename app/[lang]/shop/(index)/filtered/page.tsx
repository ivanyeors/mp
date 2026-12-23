import { ShopResults, type ShopQuery } from "../shop-results";

interface Props {
  params: Promise<{ lang: string }>;
  searchParams: Promise<ShopQuery>;
}

export default async function FilteredShopPage({ params, searchParams }: Props) {
  const [{ lang }, sp] = await Promise.all([params, searchParams]);
  return <ShopResults lang={lang} sp={sp} />;
}
