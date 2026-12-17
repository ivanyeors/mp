import { TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";

export function NeedsAttentionBadge() {
    return (
        <Badge
            variant="outline"
            className="gap-1 border-red-200 bg-red-100 text-red-800 dark:border-red-800 dark:bg-red-900/40 dark:text-red-200"
        >
            <TriangleAlert className="h-3 w-3" aria-hidden />
            Needs attention
        </Badge>
    );
}
