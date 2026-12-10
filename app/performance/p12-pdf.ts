import { PDFDocument,PDFString,StandardFonts,rgb,type PDFFont } from "pdf-lib";
import { units,showNumber,type Entry,type ExecutiveReport } from "./p12-model";
import { dateLabel } from "../crm/model";

const white=rgb(1,1,1),ink=rgb(.07,.11,.09), muted=rgb(.26,.34,.30), lime=rgb(.36,.55,.09);
const W=595.28,H=841.89,P=48,limit=W-P*2;
const substitutions:Record<string,string>={ "→":">","–":"-","—":"-","…":"...","’":"'","‘":"'","“":'"',"”":'"',"•":"·","↗":">","✓":"OK" };
function printable(value:string,font:PDFFont) {
  return Array.from(value.normalize("NFC").replace(/\r\n?/g,"\n")).map(char=>{
    if(char==="\n")return char;
    const value=substitutions[char] ?? char;
    try { font.encodeText(value);return value; }
    catch {
      const simple=char.normalize("NFD").replace(/\p{M}/gu,"");
      return /^[ -~]+$/.test(simple) ? simple : "?";
    }
  }).join("");
}

function wrap(value:string,font:PDFFont,size:number) {
  const result:string[]=[];
  for(const paragraph of printable(value,font).split("\n")){
    let line="";
    for(const word of paragraph.split(/\s+/).filter(Boolean)){
      const joined=line ? line+" "+word : word;
      if(font.widthOfTextAtSize(joined,size)<=limit){line=joined;continue;}
      if(line)result.push(line);
      let next="";
      for(const char of word) {
        if(font.widthOfTextAtSize(next+char,size)>limit){result.push(next);next=char;}
        else next+=char;
      }
      line=next;
    }
    result.push(line);
  }
  return result;
}

export async function executivePdf(report:Entry<ExecutiveReport>,origin:string) {
  const doc=await PDFDocument.create();
  doc.setTitle(report.data.text.title);doc.setAuthor("HUB EBA");
  doc.setCreationDate(new Date(report.created));doc.setModificationDate(new Date(report.created));
  const regular=await doc.embedFont(StandardFonts.Helvetica);
  const bold=await doc.embedFont(StandardFonts.HelveticaBold);
  let page=doc.addPage([W,H]);let y=H-P;
  function header() {
    page.drawRectangle({x:0,y:0,width:W,height:H,color:white});
    page.drawText("HUB EBA  /  PERFORMANCE",{x:P,y,size:10,font:bold,color:lime});
    y-=22;
    page.drawLine({start:{x:P,y},end:{x:W-P,y},thickness:1,color:lime});
    y-=23;
  }
  function room(height:number) {
    if(y-height>=P)return;
    page=doc.addPage([W,H]);y=H-P;header();
  }
  function draw(value:string,size=11,font=regular,color=ink) {
    for(const line of wrap(value,font,size)) {
      room(size+5);
      if(line)page.drawText(line,{x:P,y,size,font,color});
      y-=size+5;
    }
  }
  function heading(label:string) {
    room(47);y-=10;draw(label,13,bold);
  }
  function section(label:string,value:string) {
    heading(label);
    draw(value || "Sem registro para este período.");
  }
  header();
  const {snapshot,text}=report.data;
  draw(text.title,22,bold);
  draw(snapshot.account+"  ·  "+dateLabel(snapshot.from)+" a "+dateLabel(snapshot.through),11,regular,muted);
  draw("Versão aprovada "+report.revision+"  ·  "+dateLabel(report.created.slice(0,10)),10,regular,muted);
  section("Resumo executivo",text.summary);
  const {crm}=snapshot.current;
  const prev=snapshot.prior.crm;
  section("Indicadores do CRM",
    "Período anterior: "+dateLabel(snapshot.prior.from)+" a "+dateLabel(snapshot.prior.through)+
    "\nValor pontual contratado: "+showNumber(crm.contracted,"BRL")+" | anterior: "+showNumber(prev.contracted,"BRL")+
    "\nNovas oportunidades: "+crm.entries+" | anterior: "+prev.entries+"\nVendas ganhas: "+crm.sales+" | anterior: "+prev.sales+
    "\nConversão em venda: "+showNumber(crm.winRate,"%")+" ("+crm.denominator+" desfechos elegíveis) | anterior: "+showNumber(prev.winRate,"%")+
    "\nTicket médio pontual: "+showNumber(crm.ticket,"BRL")+" | anterior: "+showNumber(prev.ticket,"BRL"));
  if(snapshot.current.media.length) {
    const prior=new Map(snapshot.prior.media.map(item=>[JSON.stringify([item.source,item.metric,item.unit]),item]));
    const coverage=(days:number|null)=>days===null ? "cobertura indisponível" : days+" dias com leitura";
    section("Resultados por fonte",snapshot.current.media.map(item=>{
      const baseline=prior.get(JSON.stringify([item.source,item.metric,item.unit]));
      return item.label+" · "+units[item.metric].name+": "+showNumber(item.value,item.unit)+
        " ("+coverage(item.coverage)+")"+(baseline ? " | anterior: "+showNumber(baseline.value,baseline.unit)+" ("+coverage(baseline.coverage)+")" : "");
    }).join("\n"));
  }
  section("Pontos positivos",text.positives);
  section("Gargalos",text.bottlenecks);
  section("Limitações",text.limitations);
  section("Ações propostas",text.actions);
  if(snapshot.evidence.length) {
    heading("Evidências e critérios");
    for(const item of snapshot.evidence) {
      const detail=item.from+" a "+item.through+" | observado: "+showNumber(item.value,item.unit)+" | referência: "+showNumber(item.target,item.unit)+
        " | cobertura: "+item.coverage+"/"+item.expectedDays+" dias"+(item.sample===null ? "" : " | amostra: "+item.sample)+
        (item.source ? " | ID da fonte: "+item.source : " | fonte: CRM")+"\n"+item.reason;
      room(16*(1+wrap(detail,regular,11).length));
      draw(item.label+" · "+item.status,11,bold);
      draw(detail);
    }
  }
  function link(label:string,path:string) {
    room(16);
    const width=bold.widthOfTextAtSize(label,10);
    const annotation=doc.context.obj({Type:"Annot",Subtype:"Link",Rect:[P,y-2,P+width,y+10],Border:[0,0,0],
      A:{S:"URI",URI:PDFString.of(origin+path)}});
    page.node.addAnnot(doc.context.register(annotation));
    draw(label,10,bold,lime);
  }
  if(snapshot.investigations.length) {
    heading("Investigações e decisões PICO");
    for(const item of snapshot.investigations) {
      room(48);
      draw(item.conclusion);
      link("Abrir investigação · versão "+item.revision,"/performance?"+new URLSearchParams({
        cliente:snapshot.company,investigacao:item.id,revisao:String(item.revision)})+"#investigacoes");
      if(item.decision)link("Abrir decisão PICO","/carteira?"+new URLSearchParams({
        vista:"contas",conta:snapshot.company,aba:"plano",versao:String(item.decision.version)})+"#decisao-"+item.decision.decision);
    }
  }
  if(snapshot.weekly)section("Revisão semanal de origem","Semana de "+dateLabel(snapshot.weekly.week)+" · leitura registrada em "+dateLabel(snapshot.weekly.generated.slice(0,10)));
  doc.getPages().forEach((page,index)=>page.drawText(`HUB EBA  ·  ${index+1} / ${doc.getPageCount()}`,{x:P,y:28,size:9,font:regular,color:muted}));
  return doc.save();
}
