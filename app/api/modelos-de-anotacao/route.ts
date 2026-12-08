import { z } from "zod";
import { uuid } from "../../meu-espaco/model";
import { noteTemplateStructure } from "../../meu-espaco/note-templates";
import { missing, readSpaceJson, reply, SpaceError, spaceRequest } from "../../meu-espaco/server";

export const dynamic = "force-dynamic";
const name=z.string().trim().min(1).max(72);
const command=z.discriminatedUnion("action",[
  z.object({action:z.literal("create"),id:uuid,name,structure:noteTemplateStructure}).strict(),
  z.object({action:z.literal("rename"),id:uuid,name}).strict(),
  z.object({action:z.literal("delete"),id:uuid}).strict(),
]);

export async function GET(request:Request){
  return spaceRequest(request,async({db,id})=>{
    const templates=await db.prepare("SELECT id,name,structure FROM space_note_templates WHERE member=? ORDER BY name COLLATE NOCASE,id")
      .bind(id).all<{id:string;name:string;structure:string}>();
    return reply({items:templates.results.map(row=>({...row,structure:noteTemplateStructure.parse(JSON.parse(row.structure))}))});
  });
}

export async function POST(request:Request){
  return spaceRequest(request,async({db,id})=>{
    const change=command.parse(await readSpaceJson(request));
    if(change.action==="create"){
      const structure=JSON.stringify(change.structure);
      const saved=await db.prepare(`INSERT INTO space_note_templates(id,member,name,structure)
        SELECT ?,?,?,? WHERE (SELECT count(*) FROM space_note_templates WHERE member=?)<30
        ON CONFLICT(id) DO NOTHING`).bind(change.id,id,change.name,structure,id).run();
      if(!saved.meta.changes && !(await db.prepare("SELECT 1 FROM space_note_templates WHERE id=? AND member=? AND name=? AND structure=?")
        .bind(change.id,id,change.name,structure).first())) throw new SpaceError("Não foi possível adicionar o modelo. Você pode guardar até 30 modelos.",409);
    }else{
      const result=change.action==="rename"
        ? await db.prepare("UPDATE space_note_templates SET name=? WHERE id=? AND member=?").bind(change.name,change.id,id).run()
        : await db.prepare("DELETE FROM space_note_templates WHERE id=? AND member=?").bind(change.id,id).run();
      if(!result.meta.changes)throw missing();
    }
    return reply({ok:true});
  });
}
