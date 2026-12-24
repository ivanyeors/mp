import { z } from "zod/v4";
import type { HomeAddress } from "./home-visit";

const singleLine = /^[^\r\n\u0085\u2028\u2029]*$/;

export const homeAddressSchema: z.ZodType<HomeAddress> = z.object({
  postalCode: z.string().trim().max(20),
  street: z.string().trim().min(3).max(200).regex(singleLine),
  unit: z.string().trim().max(20).regex(singleLine).optional().transform((v) => v || undefined),
  accessNotes: z.string().trim().max(300).optional().transform((v) => v || undefined),
});
