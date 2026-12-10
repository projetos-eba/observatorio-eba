import { activeClient } from "../lixeira/server";
import { offsetDay } from "./model";

export function commercialEvents(db: D1Database, scope: { sql: string; args: string[] }, from: string, through: string) {
  const eventFilter = "(enteredStage IS NOT NULL OR kind IN ('Atualização','Cadastro','Venda ganha','Perda'))";
  return db.prepare(`SELECT a.id,a.deal,d.company,a.kind,a.at,a.note,a.revision,COALESCE(a.sourceAtEvent,d.source) source,
      CASE WHEN a.kind='Venda ganha' THEN 'Venda' WHEN a.enteredStage IS NOT NULL THEN a.enteredStage
      WHEN a.kind='Cadastro' AND a.revision=1 THEN 'Entrada'
      WHEN a.kind='Atualização' AND (a.note IN ('Entrada','Qualificação','Diagnóstico','Proposta','Negociação')
        OR substr(a.note,1,instr(a.note,' · ')-1) IN ('Entrada','Qualificação','Diagnóstico','Proposta','Negociação'))
        THEN CASE WHEN instr(a.note,' · ')>0 THEN substr(a.note,1,instr(a.note,' · ')-1) ELSE a.note END END stage,
      CASE WHEN a.kind='Venda ganha' THEN COALESCE(json_extract(a.commercialData,'$.once'),d.once) END once
      FROM crm_activities a JOIN crm_deals d ON d.id=a.deal WHERE ${scope.sql} AND ${activeClient("d.company")}
      AND ${eventFilter} AND a.at<? AND d.id IN(SELECT deal FROM crm_activities WHERE at>=? AND at<? AND ${eventFilter})
      ORDER BY a.deal,a.revision`).bind(...scope.args, offsetDay(through, 1) + "T03:00:00", from + "T03:00:00", offsetDay(through, 1) + "T03:00:00");
}
