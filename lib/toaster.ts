import { persistently } from "@/lib/persistent-load";

export const loadToaster = persistently(() => import("sonner").then((m) => m.Toaster));
