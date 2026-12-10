import { brandsFor } from "../conteudo/server";
import { accountScope, dealScope, type WorkspaceSession } from "../crm/session";
import { visibleTasks } from "../execucao/p13-tasks";
import { activeClient } from "../lixeira/server";
import { projectAccess } from "../projetos/access";
import { defaults, destinations, roles, type AccessView, type Setup, type SetupView } from "./model";

type Row = { revision:number;document:string;command:string };
type Evidence = { id:string;title:string;description:string;href:string;query:D1PreparedStatement };
export const isAdminWrite = "EXISTS(SELECT 1 FROM workspace_permissions WHERE member=? AND scope='admin' AND target='')";

export async function readSetup(session:WorkspaceSession) {
  const existing = await session.db.prepare("SELECT revision,document,command FROM workspace_setup WHERE member=?").bind(session.id).first<Row>();
  return { revision:existing?.revision ?? 0, command:existing?.command, value:existing ? JSON.parse(existing.document) as Setup : defaults };
}

export async function allowedSetup(session:WorkspaceSession) {
  const {db,id,admin}=session;
  const account=accountScope(session,"a.company");
  const deal=dealScope(session,"d");
  const [brands,touches]=await Promise.all([
    brandsFor(session),
    db.prepare(`SELECT EXISTS(SELECT 1 FROM crm_accounts a WHERE ${account.sql} AND ${activeClient("a.company")}) accounts,
      EXISTS(SELECT 1 FROM crm_deals d WHERE ${deal.sql} AND ${activeClient("d.company")}) deals`).bind(...account.args,...deal.args).first<{accounts:number;deals:number}>(),
  ]);
  const activeBrands=brands.filter(row=>row.active && !row.archivedAt);
  const canContent=admin || activeBrands.length>0;
  const canCommercial=admin || !!(touches?.accounts||touches?.deals);
  const canPerformance=admin || !!touches?.accounts;
  const includes=(value:string)=>value==="commercial" ? canCommercial : value==="content" ? canContent : value==="performance" ? canPerformance : true;
  return {
    destinations:destinations.filter(row=>includes(row.id)).map(row=>row.id),
    roles:roles.filter(role=>role==="Gestão" ? admin : role==="Comercial" ? canCommercial : role==="Conteúdo" ? canContent : true),
    brands:activeBrands.map(row=>row.id),db,id,
  };
}

export async function setupView(session:WorkspaceSession,compact=false):Promise<SetupView> {
  const [saved,allowed]=await Promise.all([readSetup(session),allowedSetup(session)]);
  const value = { ...saved.value,
    start:allowed.destinations.includes(saved.value.start) ? saved.value.start : defaults.start,
    shortcuts:saved.value.shortcuts.filter(id=>allowed.destinations.includes(id)),
    role:allowed.roles.includes(saved.value.role) ? saved.value.role : defaults.role,
  };
  const result={admin:session.admin,value,revision:saved.revision,destinations:allowed.destinations,roles:allowed.roles,steps:[] as SetupView["steps"]};
  if(compact)return result;
  const {db,id}=allowed;
  const task=visibleTasks(session);
  const project=projectAccess(session,"p","active");
  const account=accountScope(session,"d.company");
  const deal=dealScope(session,"d");
  const brands=JSON.stringify(allowed.brands);
  const steps:Record<Setup["role"],Evidence[]> = {
    "Primeiros passos":[
      {id:"capture",title:"Capture uma ideia",description:"Use Capturar e salve um título. O item chega à Caixa de entrada.",href:"/caixa-de-entrada",
        query:db.prepare("SELECT 1 FROM space_captures WHERE owner=? LIMIT 1").bind(id)},
      {id:"project",title:"Organize uma entrega em um projeto",description:"Crie um projeto ou vincule um registro a um projeto que você acompanha.",href:"/projetos",
        query:db.prepare(`SELECT 1 FROM projects p WHERE ${project.sql} AND (p.creator=? OR EXISTS (
          SELECT 1 FROM project_events e WHERE e.project=p.id AND e.author=?)) LIMIT 1`).bind(...project.args,id,id)},
    ],
    "Comercial":[
      {id:"opportunity",title:"Cadastre uma oportunidade",description:"Abra o Funil e registre uma oportunidade de uma conta que você acompanha.",href:"/crm?vista=funil",
        query:db.prepare(`SELECT 1 FROM crm_activities a JOIN crm_deals d ON d.id=a.deal WHERE a.author=? AND a.kind='Cadastro' AND ${deal.sql} AND ${activeClient("d.company")} LIMIT 1`).bind(id,...deal.args)},
      {id:"contact",title:"Registre uma interação",description:"Na ficha da oportunidade, registre o contato e combine o próximo passo.",href:"/crm?vista=funil",
        query:db.prepare(`SELECT 1 FROM crm_activities a JOIN crm_deals d ON d.id=a.deal WHERE a.author=? AND a.kind IN
          ('WhatsApp','Ligação','Reunião','E-mail','Nota') AND ${deal.sql} AND ${activeClient("d.company")} LIMIT 1`).bind(id,...deal.args)},
    ],
    "Conteúdo":[
      {id:"study",title:"Abra e avance em um estudo",description:"Encontre um material e marque uma parte do checklist de leitura.",href:"/conteudo?vista=biblioteca",
        query:db.prepare("SELECT 1 FROM library_reading WHERE member=? AND brand IN (SELECT value FROM json_each(?)) AND (progress>0 OR completed=1 OR EXISTS(SELECT 1 FROM json_each(library_reading.checks) WHERE value=1)) LIMIT 1").bind(id,brands)},
      {id:"piece",title:"Salve a primeira pauta",description:"No Planejamento, salve uma pauta com objetivo e formato.",href:"/conteudo?vista=editorial",
        query:db.prepare("SELECT 1 FROM hub_entries e JOIN hub_commands c ON c.version=e.version WHERE e.kind='edition' AND c.author=? AND e.brand IN (SELECT value FROM json_each(?)) LIMIT 1").bind(id,brands)},
    ],
    "Operação":[
      {id:"task",title:"Organize uma tarefa",description:"Na fila de Execução, crie uma tarefa ou avance uma que já está com você.",href:"/execucao",
        query:db.prepare(`SELECT 1 FROM (${task.sql}) t WHERE t.owner=? AND (t.revision>1 OR t.taskTable='execution_personal_tasks' OR EXISTS(SELECT 1 FROM execution_records r WHERE r.task=t.id AND r.kind='taskCreate' AND r.actor=?)) LIMIT 1`).bind(...task.args,id,id)},
      {id:"effort",title:"Registre esforço na tarefa",description:"Abra a tarefa e anote o tempo que você realmente usou.",href:"/execucao?aba=capacidade",
        query:db.prepare("SELECT 1 FROM execution_records WHERE kind='effort' AND member=? AND json_extract(data,'$.voided')=0 LIMIT 1").bind(id)},
    ],
    "Gestão":[
      {id:"decision",title:"Registre uma decisão com evidência",description:"Abra o cliente, registre uma decisão e indique quando ela será revisada.",href:"/carteira?vista=pauta",
        query:db.prepare(`SELECT 1 FROM carteira_decisions d JOIN carteira_commands c ON c.version=d.version WHERE c.author=? AND ${account.sql} AND ${activeClient("d.company")} LIMIT 1`).bind(id,...account.args)},
      {id:"closing",title:"Revise a rentabilidade do mês",description:"Confira a composição dos custos e salve uma revisão do fechamento.",href:"/execucao?aba=rentabilidade",
        query:db.prepare("SELECT 1 FROM execution_records WHERE kind='closing' AND actor=? LIMIT 1").bind(id)},
    ],
  };
  const selected=steps[value.role];
  const done=await db.batch(selected.map(step=>step.query));
  result.steps=selected.map(({query:_,...step},index)=>{void _;return {...step,done:done[index].results.length>0};});
  return result;
}

export async function accessView(session:WorkspaceSession, member:string, page:number):Promise<AccessView> {
  const {db}=session;
  const [members,accounts,brands,grants,assignments,audit]=await db.batch<Record<string,unknown>>([
    db.prepare("SELECT id,name FROM crm_members ORDER BY name,id"),
    db.prepare(`SELECT c.id,c.name FROM crm_accounts a JOIN crm_companies c ON c.id=a.company WHERE ${activeClient("a.company")} ORDER BY c.name,c.id`),
    db.prepare(`SELECT c.id,c.name FROM crm_companies c WHERE ${activeClient("c.id")} ORDER BY c.name,c.id`),
    db.prepare("SELECT p.scope,p.target,m.name author,p.grantedAt at FROM workspace_permissions p JOIN crm_members m ON m.id=p.grantedBy WHERE p.member=? ORDER BY p.scope,p.target").bind(member),
    db.prepare(`SELECT DISTINCT c.id,c.name label,'Oportunidade atribuída' source,'account' scope FROM crm_deals d JOIN crm_companies c ON c.id=d.company
      WHERE d.owner=? AND ${activeClient("c.id")}
      UNION SELECT c.id,c.name,'Passagem comercial','account' FROM crm_handoffs h JOIN crm_companies c ON c.id=h.company
      WHERE h.lead=? AND ${activeClient("c.id")}
      UNION SELECT p.id,p.title,CASE WHEN p.owner=? THEN 'Responsável do projeto' ELSE 'Equipe do projeto' END,'project'
      FROM projects p WHERE p.status NOT IN ('Arquivado','Rascunho') AND (p.owner=? OR EXISTS(SELECT 1 FROM project_members pm WHERE pm.project=p.id AND pm.member=?))
        AND (p.company IS NULL OR (${activeClient("p.company")} AND (
          EXISTS(SELECT 1 FROM workspace_permissions a WHERE a.member=? AND (a.scope='admin' OR (a.scope='account' AND a.target=p.company))) OR
          EXISTS(SELECT 1 FROM crm_deals d WHERE d.owner=? AND d.company=p.company) OR
          EXISTS(SELECT 1 FROM crm_handoffs h WHERE h.lead=? AND h.company=p.company))))
      ORDER BY 2,3`).bind(member,member,member,member,member,member,member,member),
    db.prepare(`SELECT e.command,m.name member,a.name author,e.scope,
      coalesce(CASE WHEN e.scope='brand' AND e.target='eba' THEN 'EBA Growth' END,c.name,e.target) target,e.action,e.at
      FROM workspace_access_events e JOIN crm_members m ON m.id=e.member JOIN crm_members a ON a.id=e.author
      LEFT JOIN crm_companies c ON c.id=CASE WHEN e.scope='brand' THEN substr(e.target,7) ELSE e.target END
      WHERE e.member=? ORDER BY e.at DESC,e.command DESC LIMIT 21 OFFSET ?`).bind(member,(page-1)*20),
  ]);
  return {member,current:session.id,members:members.results as AccessView["members"],accounts:accounts.results as AccessView["accounts"],
    brands:[{id:"eba",name:"EBA Growth"},...brands.results.map(row=>({id:"conta:"+row.id,name:String(row.name)}))],
    grants:grants.results as AccessView["grants"],derived:assignments.results as AccessView["derived"],
    audit:audit.results.slice(0,20) as AccessView["audit"],page,next:audit.results.length>20};
}
