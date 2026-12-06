import { z } from "zod";

const schema = z.object({
  fields: z.record(z.string().max(4000)),
  id: z.string().uuid(),
  requestId: z.string().uuid().optional(),
  step: z.number().int().min(0).max(3).optional(),
});
type Draft = z.infer<typeof schema>;

export function readFormDraft(key: string): Draft | undefined {
  try {
    const result = schema.safeParse(JSON.parse(sessionStorage.getItem(key) ?? "null"));
    return result.success ? result.data : undefined;
  } catch {
    return undefined;
  }
}

export function storeFormDraft(key: string, draft: Draft | null): boolean {
  try {
    if (draft) sessionStorage.setItem(key, JSON.stringify(draft));
    else sessionStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}
