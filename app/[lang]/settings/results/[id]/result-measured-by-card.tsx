import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";

export function ResultMeasuredByCard({ children, locked }: { children: ReactNode; locked: boolean }) {
  return (
    <Card className="p-4">
      <div className="max-w-sm space-y-2">
        <label htmlFor="measured-by" className="block text-sm font-medium">
          Measured by
        </label>
        {children}
        {locked ? <p className="text-xs text-muted-foreground">Sent to the group, so it stays as sent.</p> : null}
      </div>
    </Card>
  );
}
