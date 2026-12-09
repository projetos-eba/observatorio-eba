import type { WorkspaceSession } from "../crm/session";
import { accountScope } from "../crm/session";
import { activeClient } from "../lixeira/server";
import { projectAccess } from "../projetos/access";
import type { ClientRecord, Minute, P10Data, RecordKind } from "./p10-model";

export const latestRecord = (alias: string) => `${alias}.revision=(SELECT MAX(v.revision) FROM carteira_records v WHERE v.kind=${alias}.kind AND v.id=${alias}.id)`;

export async function accountMinute(session: WorkspaceSession, company: string, minute: string) {
  const scope = accountScope(session, "r.company");
  return session.db.prepare(`SELECT r.id FROM carteira_records r WHERE r.kind='minute' AND r.id=? AND r.company=?
    AND ${latestRecord("r")} AND ${activeClient("r.company")} AND ${scope.sql}
    AND (json_extract(r.data,'$.status')<>'Rascunho' OR r.creator=? OR ?)`)
    .bind(minute, company, ...scope.args, session.id, Number(session.admin)).first();
}

export function linkMinuteDecision(db: D1Database, minute: string, decision: string, version: number) {
  return db.prepare("INSERT OR IGNORE INTO carteira_minute_decisions(minute,decision,version) VALUES(?,?,?)")
    .bind(minute, decision, version);
}

export async function loadP10(session: WorkspaceSession, company: string, minute: string): Promise<P10Data> {
  const { db, id } = session;
  const scope = accountScope(session, "r.company");
  const projects = projectAccess(session, "p", "active");
  const account = accountScope(session, "d.company");
  const visible = `(r.kind='suggestion' OR
    (r.kind='onboarding' AND r.company='' AND r.creator=?)
    OR (r.company<>'' AND ${activeClient("r.company")} AND ${scope.sql}
      AND (r.kind<>'minute' OR json_extract(r.data,'$.status')<>'Rascunho' OR r.creator=? OR ?)))`;
  const visibleArgs = [id, ...scope.args, id, Number(session.admin)];
  const [rows, links, projectRows, contacts, versions] = await db.batch([
    db.prepare(`SELECT r.kind,r.id,r.company,r.revision,r.data,r.author,r.at FROM carteira_records r
      WHERE ${latestRecord("r")} AND ${visible} AND (?='' OR r.company=? OR r.kind='suggestion')
      ORDER BY r.at DESC,r.id`).bind(...visibleArgs, company, company),
    db.prepare(`SELECT l.minute,l.decision,l.version,coalesce(json_extract(d.data,'$.title'),json_extract(d.data,'$.reason')) title
      FROM carteira_minute_decisions l JOIN carteira_records r ON r.kind='minute' AND r.id=l.minute
      JOIN carteira_decisions d ON d.id=l.decision AND d.version=l.version AND d.company=r.company
      WHERE ${latestRecord("r")} AND ${visible} AND (?='' OR r.company=?)
      ORDER BY l.version DESC`).bind(...visibleArgs, company, company),
    db.prepare(`SELECT p.id,p.company,p.title,p.status FROM projects p
      WHERE p.company IS NOT NULL AND (?='' OR p.company=?) AND ${projects.sql} ORDER BY p.title`)
      .bind(company, company, ...projects.args),
    db.prepare(`SELECT DISTINCT c.id,d.company,c.name,c.email,c.phone FROM crm_contacts c
      JOIN crm_deals d ON (d.contact=c.id OR EXISTS(SELECT 1 FROM crm_people people WHERE people.deal=d.id AND people.contact=c.id))
      JOIN crm_accounts a ON a.company=d.company
      WHERE ${account.sql} AND ${activeClient("d.company")} AND (?='' OR d.company=?) ORDER BY c.name`)
      .bind(...account.args, company, company),
    db.prepare(`SELECT r.revision,r.author,r.at,json_extract(r.data,'$.status') status FROM carteira_records r
      WHERE r.kind='minute' AND r.id=? AND EXISTS(SELECT 1 FROM carteira_records r WHERE r.kind='minute'
        AND r.id=? AND ${latestRecord("r")} AND ${visible}) ORDER BY r.revision DESC LIMIT 40`)
      .bind(minute, minute, ...visibleArgs),
  ]);
  const result: P10Data = {
    records: { onboarding: [], plan: [], minute: [], focus: [], suggestion: [] },
    decisions: links.results as P10Data["decisions"], projects: projectRows.results as P10Data["projects"],
    contacts: contacts.results as P10Data["contacts"], revisions: versions.results as P10Data["revisions"],
  };
  const taskIds = new Set<string>();
  for (const row of rows.results as (Omit<ClientRecord, "data"> & { data: string })[]) {
    const { data, ...identity } = row;
    const record = { ...identity, data: JSON.parse(String(data)) } as ClientRecord;
    (result.records[record.kind] as ClientRecord[]).push(record);
    if (record.kind === "minute") {
      for (const action of (record.data as Minute).actions) if (action.task) taskIds.add(action.task);
    }
  }
  if (taskIds.size) {
    const tasks = await db.prepare("SELECT id,status FROM delivery_tasks WHERE id IN (SELECT value FROM json_each(?))")
      .bind(JSON.stringify([...taskIds])).all<{ id: string; status: string }>();
    const statuses = new Map(tasks.results.map(({ id, status }) => [id, status]));
    for (const minute of result.records.minute) {
      for (const action of minute.data.actions) if (action.task) action.taskStatus = statuses.get(action.task);
    }
  }
  // A project can be shared with fewer people than the client.
  const allowedProjects = new Set(result.projects.map((p) => p.id));
  for (const plan of result.records.plan) {
    if (!allowedProjects.has(plan.data.project)) plan.data.project = "";
  }
  // The underlying union is discriminated by the SQL writer.
  return result;
}

export type P10Row = Omit<ClientRecord, "data"> & { creator: string; data: string; fingerprint: string };
export const recordKinds = ["onboarding", "plan", "minute", "suggestion", "focus"] as const satisfies readonly RecordKind[];
