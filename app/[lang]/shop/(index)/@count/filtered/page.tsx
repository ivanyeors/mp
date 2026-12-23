import { ShopCount, type ShopQuery } from "../../shop-results";

export const dynamic = "force-dynamic";

export default async function FilteredShopPageCount({ searchParams }: { searchParams: Promise<ShopQuery> }) {
  return <ShopCount sp={await searchParams} />;
}
