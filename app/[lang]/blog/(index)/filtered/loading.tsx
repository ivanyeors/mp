import { BlogGridSkeleton } from "@/components/skeletons/page-skeletons";
import { UnlessFiltering } from "@/components/skeletons/unless-filtering";

export default function FilteredLoading() {
  return (
    <UnlessFiltering>
      <BlogGridSkeleton />
    </UnlessFiltering>
  );
}
