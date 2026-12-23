import type { SheetContent } from "@/components/ui/sheet";

export type ControlledSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  contentProps?: Pick<React.ComponentProps<typeof SheetContent>, "id" | "onCloseAutoFocus">;
};
