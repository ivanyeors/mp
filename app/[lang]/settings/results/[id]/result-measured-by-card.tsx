import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";

export function ResultMeasuredByCard({ children, note }: { children: ReactNode; note: string | null }) {
  return (
    <Card className="p-4">
      <div className="max-w-sm space-y-2">
        <label htmlFor="measured-by" className="block text-sm font-medium">
          Measured by
        </label>
        {children}
        {note ? <p className="text-xs text-muted-foreground">{note}</p> : null}
      </div>
    </Card>
  );
}
