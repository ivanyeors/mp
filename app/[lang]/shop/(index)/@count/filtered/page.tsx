import { ShopCount, type ShopQuery } from "../../shop-results";

export default async function FilteredShopPageCount({ searchParams }: { searchParams: Promise<ShopQuery> }) {
  return <ShopCount sp={await searchParams} />;
}
