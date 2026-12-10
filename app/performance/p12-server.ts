import { z } from "zod";
import { fingerprint } from "../../lib/fingerprint";
import { validDate } from "../carteira/csv";
import { offsetDay,today } from "../crm/model";
import { accountScope,canAccessBrand,dealScope,type WorkspaceSession } from "../crm/session";
import { readExperiment } from "../radar/flow-server";
import { activeClient } from "../lixeira/server";
import { anomalyChecks,dayGap,quarterDates,quarterOf,type Review,type Source } from "./model";
import { preferredPeriod } from "./consultation";
import { detectAnomalies,getPerformanceSources,type Scope } from "./report";
import { readAccountPeriods,readPeriod } from "./p12-reading";
import { alertStates,crmMetrics,dispositions,providerMetrics,showNumber,sourceName,units,windows,
  type DecisionLink,type Entry,type Evidence,type ExecutiveReport,type Indicator,type IndicatorMetric,
  type Investigation,type P12Data,type Range,type Reading,type ReportSnapshot } from "./p12-model";

export class PerformanceError extends Error {
  constructor(message:string,readonly status=400){super(message);}
}
const date=z.string().refine(validDate);
const key=z.string().regex(/^[a-zA-Z0-9-]{1,90}$/);
const account=z.string().trim().min(1).max(240);
const metric=z.enum(Object.keys(units) as [IndicatorMetric,...IndicatorMetric[]]);
const version=z.number().int().nonnegative().max(1000000);
const text=z.string().trim().max(4000);
const price=z.number().finite().nonnegative().max(1e12);
const range=z.object({from:date,through:date}).strict();
const config=z.object({name:z.string().trim().min(1).max(110),metric,source:z.string().max(100),unit:z.string().trim().min(1).max(35),
  window:z.enum(windows),direction:z.enum(["min","max"]),target:price,tolerance:price,minimum:z.number().int().nonnegative().max(1e8),active:z.boolean()}).strict();
const reportText=z.object({title:z.string().trim().min(1).max(140),summary:text,positives:text,bottlenecks:text,limitations:text,actions:text}).strict();
const change=z.discriminatedUnion("type",[
  z.object({type:z.literal("indicator"),value:config}).strict(),
  z.object({type:z.literal("investigate"),range,status:z.enum(alertStates),hypothesis:text,checklist:z.array(text).max(8),notes:text,
    conclusion:text,disposition:z.enum(dispositions),experiment:z.object({id:key,revision:version.positive()}).strict().optional()}).strict(),
  z.object({type:z.literal("reportCreate"),range,week:date.optional()}).strict(),
  z.object({type:z.literal("reportEdit"),value:reportText}).strict(),
  z.object({type:z.literal("reportSubmit"),value:reportText.optional()}).strict(),
  z.object({type:z.literal("reportReturn")}).strict(),
  z.object({type:z.literal("reportApprove")}).strict(),
  z.object({type:z.literal("reportRevise")}).strict(),
]);
export const command=z.object({company:account,id:key,revision:version,command:z.string().uuid(),change}).strict();
type Command=z.infer<typeof command>;
type Kind="indicator"|"investigation"|"report";
type Stored=Entry<string> & {kind:Kind};

export function scopedAccount(session:WorkspaceSession, company=""):Scope {
  const scope=accountScope(session,"a.company");
  return {sql:`(${scope.sql}) AND ${activeClient("a.company")}${company ? " AND a.company=?" : ""}`,
    args:[...scope.args,...(company ? [company] : [])]};
}
async function requireClient(session:WorkspaceSession,company:string) {
  const scope=scopedAccount(session,company);
  const row=await session.db.prepare(`SELECT c.name FROM crm_accounts a JOIN crm_companies c ON c.id=a.company WHERE ${scope.sql}`)
    .bind(...scope.args).first<string>("name");
  if (!row) throw new PerformanceError("Conta indisponível.",404);
  return row;
}
export function checkRange(value:Range) {
  if (!range.safeParse(value).success || value.through>today() || value.from>value.through || dayGap(value.through,value.from)>91)
    throw new PerformanceError("Confira o período. Selecione até 92 dias, com data final até hoje.");
  return value;
}
function entry<T>({data,...row}:Entry<string>):Entry<T>{return {...row,data:JSON.parse(data)};}

export async function readVersions<T>(db:D1Database,company:string,kind:Kind,id:string,revision?:number) {
  const rows=await db.prepare(`SELECT id,company,revision,author,created,data FROM performance_p12_versions
    WHERE company=? AND kind=? AND id=? ${revision ? "AND revision=?" : ""} ORDER BY revision DESC LIMIT 40`)
    .bind(company,kind,id,...(revision ? [revision] : [])).all<Entry<string>>();
  return rows.results.map(entry<T>);
}

export async function completedInvestigation(session:WorkspaceSession,company:string,id:string,revision:number) {
  await requireClient(session,company);
  const item=(await readVersions<Investigation>(session.db,company,"investigation",id,revision))[0];
  if (!item || item.data.status!=="Resolvido" || !item.data.conclusion)
    throw new PerformanceError("Resolva a investigação antes de propor uma decisão.",409);
  return item;
}

export async function evidenceKey(e:Evidence) {
  return "alert-"+(await fingerprint(JSON.stringify([e.company,e.source,e.metric,e.rule,e.ruleId || "",e.from,e.through]))).slice(0,44);
}

function limits(config:Indicator) {
  return config.direction==="min" ? config.target-config.tolerance : config.target+config.tolerance;
}

export function evaluate(config:Entry<Indicator>,reading:Reading,source?:Source):Evidence {
  const {metric,minimum,target,direction}=config.data;
  const measure=reading.media.find(value=>value.source===config.data.source && value.metric===metric);
  const crm=!config.data.source;
  const value=crm ? (metric==="opportunities" ? reading.opportunities :
    metric==="contracted" || metric==="winRate" || metric==="ticket" ? reading.crm[metric] : null) : measure?.value ?? null;
  const expectedDays=dayGap(reading.through,reading.from)+1;
  const coverage=crm ? expectedDays : measure?.coverage ?? 0;
  const sample=metric==="winRate" ? reading.crm.denominator : metric==="ticket" ? reading.crm.sales : coverage;
  const threshold=limits(config.data);
  const unit=metric==="spend" ? source?.currency || "Moeda desconhecida" : config.data.unit;
  const name=config.data.name;
  let status:Evidence["status"]="Adequado";
  let reason="O indicador está dentro do limite configurado.";
  let action="Acompanhe a evolução no próximo período.";
  if (config.data.source && (!source?.connected || source.error)) {
    status="Falha de integração";reason="A fonte está desconectada ou a última coleta registrou falha.";action="Confira a conexão e a coleta em Integrações.";
  } else if (!crm && (source?.throughDay || "") && source!.throughDay<reading.through) {
    status="Desatualizado";reason="A cobertura da fonte termina antes do fim do período.";action="Confira a importação e aguarde a atualização da fonte.";
  } else if (value===null && crm && (metric==="winRate" || metric==="ticket")) {
    status="Dados insuficientes";reason="O denominador do cálculo está zerado neste período.";action="Aguarde novos desfechos comerciais.";
  } else if (value===null) {
    status="Sem dados";reason="A fonte não entregou observações para este indicador.";action="Confira fonte, definição e período.";
  } else if (sample<minimum || coverage<expectedDays || metric==="spend" && !source?.currency) {
    status="Dados insuficientes";reason=sample<minimum ? "A amostra está abaixo do mínimo configurado." :
      coverage<expectedDays ? "Há dias sem leitura para este indicador." : "A moeda da fonte ainda não foi identificada.";
    action="Aguarde dados suficientes ou confira a configuração da fonte.";
  } else if (direction==="min" ? value<threshold : value>threshold) {
    status=direction==="min" ? "Abaixo da meta" : "Desvio";
    reason=(direction==="min" ? "O valor observado ficou abaixo de " : "O valor observado ficou acima de ")+showNumber(threshold,unit)+", o limite do alerta.";
    action=anomalyChecks[metric as keyof typeof anomalyChecks] || "Confira os desfechos e alterações registradas no CRM.";
  }
  return {company:config.company, source:config.data.source,label:name,metric,unit,from:reading.from,through:reading.through,
    value,target,threshold,coverage,expectedDays,sample,minimum,synced:source?.synced || "",
    observedThrough:crm ? reading.through : source?.throughDay || "",status,reason,action,rule:"Meta e limite",
    ruleId:config.id,ruleRevision:config.revision};
}
function windowRange(through:string,indicator:Indicator):Range {
  return {through,from:indicator.window==="Trimestre" ? quarterDates(quarterOf(through)).start : offsetDay(through,indicator.window==="7 dias" ? -6 : -29)};
}
async function latest(session:WorkspaceSession,company:string) {
  const scope=scopedAccount(session,company);
  const r=await session.db.prepare(`SELECT v.id,v.company,v.kind,v.revision,v.author,v.created,v.data FROM performance_p12_versions v
    JOIN crm_accounts a ON a.company=v.company WHERE ${scope.sql} AND NOT EXISTS(
      SELECT 1 FROM performance_p12_versions n WHERE n.company=v.company AND n.kind=v.kind AND n.id=v.id AND n.revision>v.revision)
    ORDER BY v.created DESC,v.id`).bind(...scope.args).all<Stored>();
  return r.results;
}
async function decisionLinks(session:WorkspaceSession,company:string) {
  const scope=scopedAccount(session,company);
  return (await session.db.prepare(`SELECT l.decision,l.version,l.investigation,l.revision FROM performance_pico_links l
    JOIN crm_accounts a ON a.company=l.company WHERE ${scope.sql}`).bind(...scope.args).all<DecisionLink>()).results;
}

export async function dashboard(session:WorkspaceSession, company:string, source:string, period:Range):Promise<P12Data> {
  if (company) await requireClient(session,company);
  const scope=scopedAccount(session,company);
  const {db}=session;
  const [rows,metadata,current,prior,anomaly,decisions,weeks,targets]=await Promise.all([
    latest(session,company),getPerformanceSources(db,scope),readPeriod(session,scope,period,company,source),
    readPeriod(session,scope,preferredPeriod(period.from,period.through),company,source),
    detectAnomalies(db,scope,period.from,period.through),decisionLinks(session,company),
    company ? db.prepare("SELECT week,generated FROM performance_reviews WHERE company=? ORDER BY week DESC LIMIT 20").bind(company)
      .all<{week:string;generated:string}>() : Promise.resolve({results:[]}),
    db.prepare(`SELECT t.company,t.metric,t.target FROM performance_targets t JOIN crm_accounts a ON a.company=t.company
      WHERE ${scope.sql} AND t.quarter=? ORDER BY t.company,t.metric`).bind(...scope.args,quarterOf(period.through))
      .all<{company:string;metric:IndicatorMetric;target:number}>(),
  ]);
  const indicators=rows.filter(row=>row.kind==="indicator").map(entry<Indicator>);
  const investigations=rows.filter(row=>row.kind==="investigation").map(entry<Investigation>)
    .filter(row=>!source || row.data.evidence.source===source);
  const reports=rows.filter(row=>row.kind==="report").map(entry<ExecutiveReport>);
  const sourceById=new Map(metadata.sources.map(item=>[item.id,item]));
  if (source && !sourceById.has(source)) throw new PerformanceError("Fonte indisponível.",404);
  const cache=new Map<string,ReturnType<typeof readAccountPeriods>>();
  async function read(account:string,range:Range){
    const key=range.from;
    let request=cache.get(key);
    if(!request){
      request=readAccountPeriods(session,scope,range,company);
      cache.set(key,request);
    }
    return (await request)(account);
  }
  const configured=indicators.filter(item=>item.data.active && (!source || item.data.source===source));
  const seeded:Entry<Indicator>[]=[];
  for(const target of targets.results){
    const candidates=target.metric==="opportunities" ? [""] : metadata.sources
      .filter(item=>item.company===target.company && (providerMetrics[item.provider] as readonly string[]).includes(target.metric)).map(item=>item.id);
    // Uma meta histórica de conta não pode ser replicada como meta de cada propriedade.
    if (candidates.length!==1 || source && candidates[0]!==source ||
        indicators.some(item=>item.company===target.company && item.data.metric===target.metric && item.data.source===candidates[0])) continue;
    seeded.push({id:"meta-"+target.metric,company:target.company,revision:0,author:"",created:"",
      data:{name:units[target.metric].name,metric:target.metric,source:candidates[0],unit:units[target.metric].unit,window:"Trimestre",
        direction:"min",target:target.target,tolerance:0,minimum:0,active:true}});
  }
  const rules=await Promise.all([...configured,...seeded].map(async item=>evaluate(item,
    await read(item.company,windowRange(period.through,item.data)),sourceById.get(item.data.source))));
  const anomalous:Evidence[]=anomaly.alerts.flatMap(row=>{
    const info=sourceById.get(row.source);
    if (!info?.connected || info.error || source && row.source!==source || row.metric==="spend" && !info.currency) return [];
    const unit=row.metric==="spend" ? info.currency! : units[row.metric].unit;
    return [{company:row.company,source:row.source,label:units[row.metric].name,metric:row.metric,unit,
      from:row.day,through:row.day,value:row.value,target:row.expected,threshold:null,coverage:1,expectedDays:1,
      sample:row.samples,minimum:4,synced:info.synced,observedThrough:info.throughDay,status:"Desvio",
      reason:"Diferença relevante frente à mediana do mesmo dia da semana nas últimas oito semanas.",
      action:anomalyChecks[row.metric] || "Confira a série histórica.",rule:"Desvio histórico",ruleRevision:1}];
  });
  const evaluatedSources=new Set(rules.map(item=>item.source));
  const health:Evidence[]=metadata.sources.filter(item=>!evaluatedSources.has(item.id) && (!source || source===item.id)).flatMap(item=>{
    const status=!item.connected || item.error ? "Falha de integração" : !item.throughDay ? "Sem dados" : item.throughDay<period.through ? "Desatualizado" : null;
    return status ? [{ ...period,company:item.company,source:item.id,metric:providerMetrics[item.provider][0],label:sourceName(item),unit:"",
      value:null,target:null,threshold:null,coverage:0,expectedDays:dayGap(period.through,period.from)+1,sample:null,minimum:0,
      status,synced:item.synced,observedThrough:item.throughDay,rule:"Cobertura da fonte",ruleRevision:1,
      reason:status==="Desatualizado" ? "A leitura mais recente antecede o fim do período." : status==="Sem dados" ?
        "A fonte ainda não registrou cobertura." : "A fonte está desconectada ou a última coleta registrou falha.",
      action:"Confira a situação da fonte em Integrações." }] : [];
  });
  const signals=await Promise.all([...rules,...health,...anomalous].map(async data=>({id:await evidenceKey(data),data})));
  const visibleDeals=dealScope(session,"d");
  const hasCommercialHistory=!!(current.crm.entries || current.crm.sales ||
    await db.prepare(`SELECT 1 FROM crm_deals d WHERE (${visibleDeals.sql}) AND ${activeClient("d.company")}
      ${company ? "AND d.company=?" : ""} AND EXISTS(SELECT 1 FROM crm_activities a WHERE a.deal=d.id) LIMIT 1`)
      .bind(...visibleDeals.args,...(company ? [company] : [])).first());
  return {hasCommercialHistory,indicators,investigations,reports,signals,current,prior,decisions,weeks:weeks.results};
}

async function validateIndicator(session:WorkspaceSession,company:string,value:Indicator) {
  if (!session.admin) throw new PerformanceError("Configuração reservada a administradores.",403);
  if (!value.source) {
    if (!(crmMetrics as readonly string[]).includes(value.metric)) throw new PerformanceError("Selecione a fonte deste indicador.");
  } else {
    const {sources}=await getPerformanceSources(session.db,scopedAccount(session,company));
    const source=sources.find(item=>item.id===value.source);
    if (!source || !(providerMetrics[source.provider] as readonly string[]).includes(value.metric))
      throw new PerformanceError("A métrica não está disponível para esta fonte.");
    if (value.metric==="spend" && !source.currency) throw new PerformanceError("Confira a moeda da fonte antes de registrar uma meta de investimento.");
    if (value.metric==="spend") return {...value,unit:source.currency!};
  }
  if (value.metric==="winRate" && (value.target>100 || value.tolerance>100)) throw new PerformanceError("Use um valor entre zero e 100%.");
  return {...value,unit:units[value.metric].unit};
}

async function reportSeed(session:WorkspaceSession,company:string,name:string,requested:Range,week?:string):Promise<ExecutiveReport> {
  const stored=week ? await session.db.prepare("SELECT generated,data FROM performance_reviews WHERE company=? AND week=?")
    .bind(company,week).first<{generated:string;data:string}>():null;
  if (week && !stored) throw new PerformanceError("Revisão semanal indisponível.",404);
  const period=checkRange(week ? {from:week,through:offsetDay(week,6)} : {from:requested.from,through:requested.through});
  const input=await dashboard(session,company,"",period);
  const evidence=input.signals.map(signal=>signal.data);
  const review:Review|undefined=stored ? JSON.parse(stored.data) : undefined;
  const current=review ? { ...input.current,opportunities:review.opportunities,media:review.rows.flatMap(row=>Object.entries(row.values)
    .map(([metric,value])=>({source:row.source,label:row.name,metric:metric as Reading["media"][number]["metric"],value,
      unit:metric==="spend" ? row.currency : "",coverage:row.coverage?.[metric as Reading["media"][number]["metric"]] ?? null}))) } : input.current;
  const lines=(status:Evidence["status"][])=>[...new Set(evidence.filter(item=>status.includes(item.status))
    .map(item=>item.label+" — "+item.reason))].slice(0,8).join("\n");
  const investigations=input.investigations.filter(item=>item.data.status==="Resolvido" &&
    item.data.evidence.from<=period.through && item.data.evidence.through>=period.from)
    .slice(0,15).map(item=>({id:item.id,revision:item.revision,conclusion:item.data.conclusion,
      decision:input.decisions.find(row=>row.investigation===item.id && row.revision===item.revision)}));
  const snapshot:ReportSnapshot={...period,company,account:name,created:new Date().toISOString(),
    current:{...current,media:current.media.slice(0,100)},prior:{...input.prior,media:input.prior.media.slice(0,100)},evidence:evidence.slice(0,30),investigations,
    ...(week && stored ? {weekly:{week,generated:stored.generated}} : {})};
  return {status:"Rascunho",snapshot,text:{title:("Performance · "+name).slice(0,140),
    summary:`${current.crm.entries} oportunidades registradas e ${current.crm.sales} vendas ganhas no período.`,
    positives:lines(["Adequado"]),bottlenecks:lines(["Abaixo da meta","Desvio"]),
    limitations:[lines(["Dados insuficientes","Sem dados","Desatualizado","Falha de integração"]),
      review?.pending?.length ? "A revisão semanal tinha fontes pendentes de atualização." : ""].filter(Boolean).join("\n").slice(0,4000),
    actions:investigations.map(item=>item.conclusion).join("\n").slice(0,4000)}};
}

const conflict="Este registro mudou em outra sessão. Reabra para conferir a revisão atual.";
export async function saveP12(session:WorkspaceSession,input:Command) {
  const {company,id,change,revision,command}=input;
  const name=await requireClient(session,company);
  const {db}=session;
  const kind:Kind=change.type==="indicator" ? "indicator" : change.type==="investigate" ? "investigation" : "report";
  const hash=await fingerprint(JSON.stringify([session.id,input]));
  const receipt=()=>db.prepare("SELECT company,id,revision,fingerprint FROM performance_p12_versions WHERE command=?")
    .bind(command).first<{company:string;id:string;revision:number;fingerprint:string}>();
  function confirm(row:{company:string;id:string;revision:number;fingerprint:string}) {
    if (row.fingerprint!==hash || row.company!==company) throw new PerformanceError(conflict,409);
    return {id:row.id,revision:row.revision};
  }
  const priorCommand=await receipt();
  if (priorCommand) return confirm(priorCommand);
  const head=(await readVersions<Indicator|Investigation|ExecutiveReport>(db,company,kind,id))[0];
  if ((head?.revision||0)!==revision) throw new PerformanceError(conflict,409);
  let data:Indicator|Investigation|ExecutiveReport;
  if (change.type==="indicator") {
    data=await validateIndicator(session,company,change.value);
  } else if (change.type==="investigate") {
    const evidence=(head?.data as Investigation|undefined)?.evidence ??
      (await dashboard(session,company,"",checkRange(change.range))).signals.find(item=>item.id===id)?.data;
    if (!evidence || evidence.status==="Adequado") throw new PerformanceError("Alerta indisponível para investigação.",404);
    if (change.status!=="Em investigação" && !change.conclusion) throw new PerformanceError("Registre uma conclusão ou o motivo da dispensa.");
    const {status,hypothesis,checklist,notes,conclusion,disposition,experiment}=change;
    if(experiment) {
      const prior=(head?.data as Investigation|undefined)?.experiment;
      if(prior?.id!==experiment.id || prior?.revision!==experiment.revision) {
        const test=await canAccessBrand(session,"eba") ? await readExperiment(session,experiment.id,experiment.revision) : null;
        if(!test || test.example || test.company!==company || test.project || test.status!=="Concluído")
          throw new PerformanceError("Selecione um experimento concluído e acessível da conta.");
      }
    }
    data={evidence,status,hypothesis,checklist,notes,conclusion,disposition,experiment};
  } else if (change.type==="reportCreate") {
    if (head) throw new PerformanceError("O relatório desse período já foi iniciado.",409);
    const period=change.week ? {from:change.week,through:offsetDay(change.week,6)} : change.range;
    const stable="report-"+(await fingerprint(JSON.stringify([company,period.from,period.through]))).slice(0,44);
    if(id!==stable) throw new PerformanceError("Período indisponível para este relatório.");
    data=await reportSeed(session,company,name,change.range,change.week);
  } else {
    const item=head?.data as ExecutiveReport|undefined;
    if(!item) throw new PerformanceError("Relatório indisponível.",404);
    const allowed = {reportEdit:"Rascunho",reportSubmit:"Rascunho",reportReturn:"Em revisão",
      reportApprove:"Em revisão",reportRevise:"Aprovado"} as const;
    if(item.status!==allowed[change.type]) throw new PerformanceError("A ação não está disponível neste estado.",409);
    if ((change.type==="reportApprove" || change.type==="reportReturn") && !session.admin)
      throw new PerformanceError("A revisão final é reservada a administradores.",403);
    const status=change.type==="reportSubmit" ? "Em revisão" : change.type==="reportApprove" ? "Aprovado" : "Rascunho";
    const text=(change.type==="reportEdit" || change.type==="reportSubmit") && change.value ? change.value : item.text;
    if(change.type==="reportSubmit" && !text.summary) throw new PerformanceError("Preencha o resumo antes de enviar à revisão.");
    data={...item,status,text,
      ...(change.type==="reportRevise" ? {snapshot:(await reportSeed(session,company,name,item.snapshot,item.snapshot.weekly?.week)).snapshot} : {})};
  }
  const scope=scopedAccount(session,company);
  const inserted=await db.prepare(`INSERT OR IGNORE INTO performance_p12_versions(company,kind,id,revision,command,fingerprint,author,created,data)
    SELECT ?,?,?,?,?,?,?,?,? FROM crm_accounts a WHERE ${scope.sql}
    AND coalesce((SELECT max(v.revision) FROM performance_p12_versions v WHERE v.company=a.company AND v.kind=? AND v.id=?),0)=?`)
    .bind(company,kind,id,revision+1,command,hash,session.id,new Date().toISOString(),JSON.stringify(data),...scope.args,kind,id,revision).run();
  if(inserted.meta.changes) return {id,revision:revision+1};
  const replay=await receipt();
  if(replay) return confirm(replay);
  throw new PerformanceError(conflict,409);
}

export function reportId(company:string,period:Range) {
  return fingerprint(JSON.stringify([company,period.from,period.through])).then(value=>"report-"+value.slice(0,44));
}

export async function history<T>(session:WorkspaceSession,company:string,kind:Kind,id:string,revision?:number) {
  await requireClient(session,company);
  return readVersions<T>(session.db,company,kind,id,revision);
}
