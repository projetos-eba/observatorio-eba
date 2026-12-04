import { z } from "zod";
export const idSchema = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[\w.-]+$/);
export const refSchema = z.object({
  id: idSchema,
  version: z.number().int().positive(),
});
