import { accountScope, type WorkspaceSession } from "./session";
import { activeClient } from "../lixeira/server";

export function reactivationOrigin(ctx: WorkspaceSession, run: string) {
  const scope = accountScope(ctx, "r.company");
  return ctx.db.prepare(`SELECT r.*,l.deal, p.permission,p.contact authorizedContact,b.name companyName
    FROM crm_reactivation_runs r JOIN crm_reactivation_profiles p ON p.company=r.company
    JOIN crm_companies b ON b.id=r.company LEFT JOIN crm_reactivation_links l ON l.run=r.id
    WHERE r.id=? AND r.status='interested' AND (? OR r.owner=?) AND ${scope.sql}
    AND ${activeClient("r.company")}`)
    .bind(run, Number(ctx.admin), ctx.id, ...scope.args)
    .first<{ company: string; contact: string; permission: string; authorizedContact: string; deal: string | null }>();
}

export function linkCreatedOpportunity(ctx: WorkspaceSession, run: string, deal: string, company: string, contact: string, at: string) {
  const scope = accountScope(ctx, "r.company");
  return ctx.db.prepare(`INSERT INTO crm_reactivation_links(run,deal,author,at)
    VALUES((SELECT r.id FROM crm_reactivation_runs r JOIN crm_reactivation_profiles p ON p.company=r.company
      WHERE r.id=? AND r.company=? AND r.contact=? AND p.contact=r.contact AND p.permission='authorized'
      AND r.status='interested' AND (? OR r.owner=?) AND ${scope.sql} AND ${activeClient("r.company")}),?,?,?)`)
    .bind(run,company,contact,Number(ctx.admin),ctx.id,...scope.args,deal,ctx.id,at);
}
