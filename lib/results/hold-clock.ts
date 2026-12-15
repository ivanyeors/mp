export function holdClockStart(createdAt: string, cardAuthorisedAt: string | null | undefined): string {
  return cardAuthorisedAt ?? createdAt;
}
