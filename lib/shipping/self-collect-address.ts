export function isSelfCollect(method: { collect_location_id?: string | null }): boolean {
  return Boolean(method.collect_location_id);
}

export type CollectLocationMarker = { id: string; name: string };

export function isSelfCollectAddress(address: unknown): boolean {
  return Boolean(
    address &&
      typeof address === "object" &&
      (address as { collect_location?: unknown }).collect_location,
  );
}

export function collectLocationOf(address: unknown): CollectLocationMarker | null {
  if (!isSelfCollectAddress(address)) return null;
  const marker = (address as { collect_location: Partial<CollectLocationMarker> }).collect_location;
  return marker.id && marker.name ? { id: marker.id, name: marker.name } : null;
}
