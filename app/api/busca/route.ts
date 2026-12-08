import { latestRows } from "../../conteudo/biblioteca/server";
import { accountScope, dealScope, getCrmMember } from "../../crm/session";
import { normalize } from "../../crm/model";
import { brandsFor, fail, reply } from "../../conteudo/server";
import { recordKinds, type RecordKind } from "../../workspace/records";
import { globalSearch } from "../../workspace/records.server";
import { folded } from "../../../lib/sql-search";

import { activeClient, activeItem } from "../../lixeira/server";

export const dynamic = "force-dynamic";

type Row = { id: string; title: string; detail: string | null; context: string };

export async function GET(request: Request) {
  try {
    const session = await getCrmMember();
    if (!session) return fail("Entre para pesquisar no workspace.", 401);
    const query = new URL(request.url).searchParams;
    const term = normalize((query.get("q") || "").trim().slice(0, 100));
    if (query.get("modo") === "global") {
      const type = query.get("tipo");
      if (type && !(recordKinds as readonly string[]).includes(type)) return fail("Confira o tipo da busca.");
      return reply({ groups: term.length >= 2 ? await globalSearch(session,term,type ? type as RecordKind : undefined) : [] });
    }
    const accountsOnly = query.get("tipo") === "clientes";
    if (term.length < 2 && !accountsOnly) return reply({ results: [] });
    const { db } = session;
    const account = accountScope(session, "a.company");
    const deal = dealScope(session, "d");
    const decision = accountScope(session, "p.company");
    const match = (expression: string) => `instr(${folded(expression)}, ?) > 0`;
    const statements = [
      db.prepare(`SELECT a.company id,c.name title,'' detail,'' context FROM crm_accounts a
        JOIN crm_companies c ON c.id=a.company WHERE ${account.sql} AND ${activeClient("a.company")} AND ${match("c.name")}
        ORDER BY c.name,a.company LIMIT 8`).bind(...account.args, term),
    ];
    if (!accountsOnly) {
      const brands = (await brandsFor(session)).filter((brand) => brand.active && !brand.archivedAt).map((brand) => brand.id);
      statements.push(
        db.prepare(`SELECT d.id,coalesce(c.name,x.name,'Oportunidade') title,d.service detail,d.stage context
          FROM crm_deals d LEFT JOIN crm_companies c ON c.id=d.company LEFT JOIN crm_contacts x ON x.id=d.contact
          WHERE ${deal.sql} AND ${activeClient("d.company")} AND ${match("coalesce(c.name,'')||' '||coalesce(x.name,'')||' '||d.service||' '||d.next")}
          ORDER BY d.updated DESC,d.id LIMIT 8`).bind(...deal.args, term),
        db.prepare(`SELECT p.id,coalesce(nullif(json_extract(p.data,'$.step'),''),json_extract(p.data,'$.action')) title,c.name detail,p.company context
          FROM carteira_decisions p JOIN crm_companies c ON c.id=p.company
          WHERE ${decision.sql} AND ${activeClient("p.company")} AND ${match("c.name||' '||coalesce(json_extract(p.data,'$.action'),'')||' '||coalesce(json_extract(p.data,'$.step'),'')||' '||coalesce(json_extract(p.data,'$.reason'),'')")}
          AND NOT EXISTS(SELECT 1 FROM carteira_decisions n WHERE n.id=p.id AND n.version>p.version)
          ORDER BY p.version DESC,p.id LIMIT 8`).bind(...decision.args, term),
        db.prepare(`SELECT p.id,json_extract(e.data,'$.title') title,json_extract(p.data,'$.status') detail,p.brand context
          FROM hub_entries p JOIN hub_entries e ON e.brand=p.brand AND e.id=p.id AND e.kind='edition'
          AND e.version=json_extract(p.data,'$.edition')
          WHERE p.kind='piece' AND ${activeItem('piece','p.id','p.brand')} AND p.brand IN (SELECT value FROM json_each(?))
          AND ${match("coalesce(json_extract(e.data,'$.title'),'')||' '||coalesce(json_extract(e.data,'$.format'),'')")}
          AND NOT EXISTS(SELECT 1 FROM hub_entries n WHERE n.brand=p.brand AND n.kind=p.kind AND n.id=p.id AND n.version>p.version)
          ORDER BY p.version DESC,p.id LIMIT 8`).bind(JSON.stringify(brands), term),
        db.prepare("SELECT id,title,kind detail,brand context FROM creative_materials m WHERE "+latestRows+" AND "+activeItem("material", "m.id", "m.brand")+" AND brand IN (SELECT value FROM json_each(?)) AND instr(search,?)>0 ORDER BY lower(id)=? DESC,title LIMIT 8").bind(JSON.stringify(brands),term,term),
      );
    }
    const groups = await db.batch<Row>(statements);
    const kinds = ["Cliente", "Oportunidade", "Decisão", "Conteúdo", "Biblioteca"];
    return reply({ results: groups.flatMap((group, index) => group.results.map(({ id, title, detail, context }) => {
      const accountUrl = (company: string) => "/carteira?" + new URLSearchParams({ vista: "contas", conta: company });
      const href = index === 0 ? accountUrl(id) + (accountsOnly ? "&acao=decisao#decisoes-conta" : "") :
        index === 1 ? "/crm?" + new URLSearchParams({ ficha: id }) :
        index === 2 ? accountUrl(context) + "#decisao-" + encodeURIComponent(id) :
        "/conteudo?" + new URLSearchParams({ marca: context, vista: index===4?"biblioteca":"editorial", id });
      return { id, title: title || kinds[index], detail, kind: kinds[index], href };
    })) });
  } catch {
    return fail("Não foi possível pesquisar no workspace.", 503);
  }
}
