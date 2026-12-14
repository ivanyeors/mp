"use client";

import { Button } from "@/components/ui/button";
import { openBookAppointment } from "@/lib/book-appointment";
import { cn } from "@/lib/utils";

type Props = {
  children: React.ReactNode;
  variant?: React.ComponentProps<typeof Button>["variant"];
  className?: string;
  measuredForContrast?: boolean;
};

export function BookAppointmentButton({ children, variant = "secondary", className, measuredForContrast }: Props) {
  return (
    <Button type="button" variant={variant} className={cn(className)} data-hero-copy={measuredForContrast || undefined} onClick={openBookAppointment}>
      {children}
    </Button>
  );
}
