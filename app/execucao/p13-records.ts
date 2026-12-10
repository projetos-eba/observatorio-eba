import { fingerprint } from "../../lib/fingerprint";
import type { WorkspaceSession } from "../crm/session";
import type { Context,RecordEntry } from "./p13-model";
import type { TaskSQL } from "./p13-tasks";

export class ExecutionError extends Error {
  constructor(message:string,readonly status=400){super(message);}
}
export type RecordKind="series"|"effort"|"booking"|"budget"|"pool"|"policy"|"closing"|"taskCreate";
type Row=Omit<RecordEntry<string>,"data"> & {data:string};
type Receipt={id:string;revision:number;fingerprint:string};

function deserialize<T>({data,...row}:Row):RecordEntry<T>{
  return {...row,data:JSON.parse(data)};
}

const columns="id,revision,company,project,task,member,period,actor,created,data";
export async function latestRecords<T>(db:D1Database,kind:RecordKind,where="1=1",args:(string|number|null)[]=[]){
  const rows=await db.prepare(`SELECT ${columns} FROM execution_records r WHERE kind=? AND (${where})
    AND NOT EXISTS(SELECT 1 FROM execution_records n WHERE n.kind=r.kind AND n.id=r.id AND n.revision>r.revision)
    ORDER BY r.created,r.id`).bind(kind,...args).all<Row>();
  return rows.results.map(deserialize<T>);
}

export async function latestRecord<T>(db:D1Database,kind:RecordKind,id:string,revision?:number) {
  const row=await db.prepare(`SELECT ${columns} FROM execution_records WHERE kind=? AND id=?
    ${revision===undefined ? "" : "AND revision=?"} ORDER BY revision DESC LIMIT 1`)
    .bind(kind,id,...(revision===undefined ? [] : [revision])).first<Row>();
  return row && deserialize<T>(row);
}

export async function revisions(db:D1Database,kind:RecordKind,id:string){
  return (await db.prepare("SELECT revision,created FROM execution_records WHERE kind=? AND id=? ORDER BY revision DESC LIMIT 30")
    .bind(kind,id).all<{revision:number;created:string}>()).results;
}

export const conflict="Este registro mudou. Recarregue a tela para conferir a revisão atual.";
export type WriteKey={id:string;revision:number;command:string};
type RecordInput=Context & {task:string;member:string;period:string;data:object};

export async function writeReceipt(session:WorkspaceSession,key:WriteKey,body:unknown) {
  const hash=await fingerprint(JSON.stringify([session.id,body]));
  async function find(){
    const row=await session.db.prepare("SELECT id,revision,fingerprint FROM execution_records WHERE command=?")
      .bind(key.command).first<Receipt>();
    if(!row)return;
    if(row.fingerprint!==hash)throw new ExecutionError("O pedido já foi usado com outros dados.",409);
    return {id:row.id,revision:row.revision};
  }
  return {hash,prior:await find(),find};
}

export async function appendRecord(session:WorkspaceSession,kind:RecordKind,key:WriteKey,value:RecordInput,
  receipt:Awaited<ReturnType<typeof writeReceipt>>,guard:TaskSQL={sql:"1=1",args:[]},also:D1PreparedStatement[]=[]){
  const {id,revision,command}=key;
  const next=revision+1;
  const {company,project,task,member,period,data}=value;
  const insert=session.db.prepare(`INSERT INTO execution_records(kind,id,revision,company,project,task,member,period,actor,command,fingerprint,created,data)
    SELECT ?,?,?,?,?,?,?,?,?,?,?,?,? WHERE coalesce((SELECT max(revision) FROM execution_records WHERE kind=? AND id=?),0)=?
    AND (${guard.sql})`)
    .bind(kind,id,next,company,project,task,member,period,session.id,command,receipt.hash,new Date().toISOString(),
      JSON.stringify(data),kind,id,revision,...guard.args);
  try{
    const [result]=await session.db.batch([insert,...also]);
    if(result.meta.changes)return {id,revision:next};
  }catch(error){
    const existing=await receipt.find();
    if(existing)return existing;
    if(!/constraint|unique/i.test(String(error)))throw error;
  }
  const existing=await receipt.find();
  if(existing)return existing;
  throw new ExecutionError(conflict,409);
}
