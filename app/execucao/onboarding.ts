import { normalize, offsetDay } from "../crm/model";

const base = [
  { id: "kickoff", title: "Realizar reunião de abertura", offset: 0, estimate: 60 },
  { id: "access", title: "Confirmar acessos, escopo e materiais", offset: 2, estimate: 90 },
  { id: "plan", title: "Validar plano e cronograma com o cliente", offset: 5, estimate: 120 },
];
const site = { id: "site", title: "Validar briefing e estrutura do site", offset: 3, estimate: 120 };
const campaign = { id: "campaign", title: "Validar mensuração e contas de anúncio", offset: 3, estimate: 120 };

export function onboarding(db: D1Database, handoff: { deal: string; company: string; lead: string; date: string; scope: string }) {
  const scope = normalize(handoff.scope);
  return [...base, ...(/site|landing page/.test(scope) ? [site] : []), ...(/campanha|trafego|midia|ads/.test(scope) ? [campaign] : [])]
    .map(({ id, title, offset, estimate }) => db.prepare(`INSERT INTO delivery_tasks
      (id,company,deal,owner,title,kind,status,due,estimate,revision) VALUES(?,?,?,?,?,'Onboarding','A fazer',?,?,1)`)
      .bind(handoff.deal + ":" + id, handoff.company, handoff.deal, handoff.lead, title, offsetDay(handoff.date, offset), estimate));
}
