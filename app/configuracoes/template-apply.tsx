"use client";

import { BookOpen } from "lucide-react";
import { useWorkspaceQuery } from "../workspace/use-query";
import { modelsApi,type ModelKind,type ModelValue,type ModelRecord } from "./template-model";

export function TemplateApply<K extends ModelKind>({kind,apply,disabled}:{kind:K;apply:(item:Extract<ModelValue,{kind:K}>)=>void;disabled?:boolean}){
  const query=useWorkspaceQuery<{items:ModelRecord[]}>(modelsApi,"Não foi possível consultar modelos.");
  const model=query.data?.items.find(row=>row.kind===kind)?.value;
  if(!model||model.kind!==kind)return null;
  return <button type="button" className="crm-secondary" disabled={disabled} onClick={()=>apply(model as Extract<ModelValue,{kind:K}>)}>
    <BookOpen size={16}/>Usar modelo da equipe
  </button>;
}
