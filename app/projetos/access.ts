import { accountScope, type WorkspaceSession } from "../crm/session";
import { activeClient } from "../lixeira/server";

export function projectAccess(session: WorkspaceSession, alias: string, mode: "active" | "read" | "manage" = "read") {
  const account = accountScope(session, alias + ".company");
  const lead = `CASE WHEN ${alias}.status='Rascunho' THEN ${alias}.creator ELSE ${alias}.owner END`;
  const roster = `(${lead}=? OR (${alias}.status<>'Rascunho' AND EXISTS (
    SELECT 1 FROM project_members pm WHERE pm.project=${alias}.id AND pm.member=?)))`;
  const member = session.admin ? "1=1" : mode === "manage" ? `${lead}=?` : roster;
  const state = mode === "active" ? `${alias}.status NOT IN ('Rascunho','Arquivado')` : "1=1";
  return {
    sql: `(${state} AND (${member}) AND (${alias}.company IS NULL OR
      ((${account.sql}) AND ${activeClient(alias + ".company")})))`,
    args: [...(session.admin ? [] : mode === "manage" ? [session.id] : [session.id, session.id]), ...account.args],
  };
}

export function compatible(company: string, recordCompany: string, internal = false) {
  return internal ? !company : !recordCompany || recordCompany === company;
}

export function experimentAccess(session: WorkspaceSession, experiment: string) {
  const scope = projectAccess(session, "ep");
  const company = "json_extract(st.data,'$.company')";
  const account = accountScope(session, company);
  return {
    sql: `(NOT EXISTS(SELECT 1 FROM project_action_origins eo JOIN projects ep ON ep.id=eo.project
        WHERE eo.kind='experiment' AND eo.id=${experiment} AND NOT (${scope.sql}))
      AND NOT EXISTS(SELECT 1 FROM store_entries st WHERE st.collection='tests' AND st.id=${experiment}
        AND ((coalesce(${company},'')<>'' AND NOT ((${account.sql}) AND ${activeClient(company)}))
        OR (coalesce(json_extract(st.data,'$.project'),'')<>'' AND NOT EXISTS(
          SELECT 1 FROM projects ep WHERE ep.id=json_extract(st.data,'$.project') AND ${scope.sql})))))`,
    args: [...scope.args, ...account.args, ...scope.args],
  };
}
