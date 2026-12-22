import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { fillingLabel, type FillingItemLike } from "@/lib/spatial-fillings/filling-groups";

type ItemsById = ReadonlyMap<number, FillingItemLike>;

export const neckSupportName = (item: { size: string | null } | undefined): string =>
  ["Neck support", item?.size].filter(Boolean).join(" ");

export const fillingName = (itemsById: ItemsById, itemId: number): string => {
  const item = itemsById.get(itemId);
  return item ? fillingLabel(item) : `Item #${itemId}`;
};

export function NeckFillingQuestions({
  pieces,
  answers,
  fillings,
  itemsById,
  onAnswer,
}: {
  pieces: ReadonlyArray<{ itemId: number; suggestedItemId: number | null }>;
  answers: ReadonlyArray<number | undefined>;
  fillings: readonly FillingItemLike[];
  itemsById: ItemsById;
  onAnswer: (piece: number, itemId: number | undefined) => void;
}) {
  const options = fillings
    .map((f) => ({ id: f.id, label: fillingLabel(f) }))
    .sort((a, b) => a.label.localeCompare(b.label));
  return pieces.map(({ itemId, suggestedItemId }, i) => {
    const answer = answers[i];
    const suggested = suggestedItemId !== null && itemsById.has(suggestedItemId) ? fillingName(itemsById, suggestedItemId) : null;
    const name = neckSupportName(itemsById.get(itemId)) + (pieces.length > 1 ? ` (${i + 1} of ${pieces.length})` : "");
    return (
      <div key={i} role="group" aria-label={name} className="space-y-2">
        <div className="text-sm font-medium text-muted-foreground">
          {name}: which filling is it made of?
          {answer === undefined && <span className="text-destructive"> (required)</span>}
        </div>
        <Select
          value={answer === undefined ? "" : String(answer)}
          onValueChange={(value) => onAnswer(i, value ? Number(value) : undefined)}
        >
          <SelectTrigger className="w-full" aria-label={`Filling for ${name}`}>
            <SelectValue placeholder="Choose filling…" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="">Choose filling…</SelectItem>
            {options.map((o) => (
              <SelectItem key={o.id} value={String(o.id)}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {suggested !== null && answer === undefined && (
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>{suggested} suggested by the recipe</span>
            <Button size="sm" variant="secondary" onClick={() => onAnswer(i, suggestedItemId!)}>
              Use {suggested}
            </Button>
          </div>
        )}
      </div>
    );
  });
}
