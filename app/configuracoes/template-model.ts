import { z } from "zod";

const line=(max:number)=>z.string().trim().min(1).max(max);
export const modelKinds=["plan","piece","experiment","sequence","checklist"] as const;
export const modelTitle:Record<typeof modelKinds[number],string>={
  plan:"Plano de ação",piece:"Pauta editorial",experiment:"Experimento",sequence:"Sequência de reativação",checklist:"Checklist de tarefa",
};
export const modelSchema=z.discriminatedUnion("kind",[
  z.object({kind:z.literal("plan"),description:line(6000),items:z.array(line(240)).min(1).max(40)}).strict(),
  z.object({kind:z.literal("piece"),description:line(6000)}).strict(),
  z.object({kind:z.literal("experiment"),description:line(6000),metric:line(500)}).strict(),
  z.object({kind:z.literal("sequence"),stages:z.array(z.object({title:line(90),message:line(1500),days:z.number().int().min(1).max(90)}).strict()).min(1).max(8)}).strict(),
  z.object({kind:z.literal("checklist"),items:z.array(line(240)).min(1).max(20)}).strict(),
]);
export type ModelValue=z.infer<typeof modelSchema>;
export type ModelKind=ModelValue["kind"];
export type ModelRecord={kind:ModelKind;value:ModelValue|null;revision:number;author:string;at:string};
export const modelsApi="/api/configuracoes/modelos";
