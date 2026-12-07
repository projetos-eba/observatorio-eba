import { z } from "zod";
import { newDocument, type Block, type NoteDocument } from "./model";

const types = ["text","heading","quote","bullets","numbered","checklist","link","external","image"] as const;
export const noteTemplateStructure = z.array(z.object({
  title:z.string().max(144),
  blocks:z.array(z.enum(types)).max(30),
}).strict()).min(1).max(16);
export type NoteTemplate = {id:string;name:string;structure:z.infer<typeof noteTemplateStructure>};
export const templatesApi = "/api/modelos-de-anotacao";

export function templateStructure(document: NoteDocument): NoteTemplate["structure"] {
  return document.sections.map(section=>({title:section.title,blocks:section.blocks.map(block=>block.type==="placeholder" ? block.blockType : block.type)}));
}

function blankBlock(type: typeof types[number]): Block {
  const id=crypto.randomUUID();
  switch(type){
    case "text": case "heading": case "quote": return {id,type,text:""};
    case "bullets": case "numbered": return {id,type,items:[{id:crypto.randomUUID(),text:""}]};
    case "checklist": return {id,type,items:[{id:crypto.randomUUID(),text:"",checked:false}]};
    case "link": case "external": case "image": return {id,type:"placeholder",blockType:type};
  }
}

export function fromPersonalTemplate(template: NoteTemplate): NoteDocument {
  return {...newDocument("Em branco"),sections:template.structure.map(section=>({
    id:crypto.randomUUID(),title:section.title,blocks:section.blocks.map(blankBlock),
  }))};
}
