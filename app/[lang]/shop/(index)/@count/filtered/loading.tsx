import { UnlessFiltering } from "@/components/skeletons/unless-filtering";

export default function CountLoading() {
  return (
    <UnlessFiltering>
      <span className="inline-block h-4 w-20 animate-pulse rounded bg-muted align-middle" />
    </UnlessFiltering>
  );
}
