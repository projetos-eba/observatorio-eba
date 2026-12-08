import { z } from "zod";
import { validDate } from "../carteira/csv";
import { recordKinds } from "../workspace/records";
import { categories, statuses } from "./model";

export const id = z.string().trim().min(1).max(180);
export const uuid = z.string().uuid();
export const date = z.string().refine(value => value === "" || validDate(value));
export const recordRefSchema = z.object({ kind: z.enum(recordKinds), id, scope: z.string().max(400) }).strict();
export const status = z.enum(statuses);
export const projectDocument = z.object({
  title: z.string().trim().max(240), objective: z.string().trim().max(6000), category: z.enum(categories),
  type: z.enum(["interno","cliente"]).optional(), company: z.string().max(180), owner: id, due: date, step: z.number().int().min(0).max(3),
  members: z.array(id).max(80),
  deliveries: z.array(z.object({id:uuid,title:z.string().trim().min(1).max(240),due:date,done:z.boolean(),task:uuid.optional()})).max(100),
}).refine(({ deliveries }) => new Set(deliveries.map(item => item.id)).size === deliveries.length);

export const revision = z.number().int().min(0).max(1_000_000_000);
const commandId = { id:uuid, command:uuid, revision };
export const projectCommand = z.discriminatedUnion("action", [
  z.object({ ...commandId, action:z.literal("save"), document:projectDocument, activate:z.boolean() }),
  z.object({ ...commandId, action:z.literal("status"), status:z.enum([...statuses,"Arquivado","Restaurar"]) }),
  z.object({ ...commandId, action:z.literal("delivery"), delivery:uuid, done:z.boolean(), task:uuid.nullable().optional() }),
]);
export const linkCommand = z.object({ project:uuid, record:recordRefSchema, command:uuid, revision, linked:z.boolean() }).strict();
