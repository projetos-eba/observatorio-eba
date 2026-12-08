import { ContextPanel } from "../projetos/context-panel";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, ArrowUpRight, Building2, CalendarDays, ChevronDown, Pencil, Phone } from "lucide-react";
import { type Activity, type Deal, type State, kinds, money, dateLabel } from "./model";
import { dealName, memberName } from "./views";
import { Contact } from "./contact";
import type { FormKind } from "./forms";
import { FormHeading, useWorkspaceDialog } from "../workspace/form-patterns";

function ActivityHistory({ deal, state, event }: { deal: Deal; state: State; event?: string }) {
  const anchor = useRef<HTMLElement>(null);
  const [selected, setSelected] = useState(event || "");
  const [kind, setKind] = useState("");
  const [before, setBefore] = useState<number | null>(null);
  const [result, setResult] = useState<{ entries: Activity[]; next: number | null }>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    const abort = new AbortController();
    const query = new URLSearchParams({ historico: deal.id, tipo: kind });
    if (before) query.set("antes", String(before));
    if (selected) query.set("evento", selected);
    async function load() {
      setLoading(true);
      setError("");
      try {
        const res = await fetch("/api/crm?" + query, { signal: abort.signal, cache: "no-store" });
        if (!res.ok) throw Error();
        setResult(await res.json());
      } catch {
        if (!abort.signal.aborted) setError("Não foi possível carregar o histórico.");
      } finally {
        if (!abort.signal.aborted) setLoading(false);
      }
    }
    queueMicrotask(() => { if (!abort.signal.aborted) void load(); });
    return () => abort.abort();
  }, [deal.id, deal.revision, kind, before, selected]);
  useEffect(() => {
    if (selected && !loading && result?.entries.length) anchor.current?.focus();
  }, [selected, loading, result]);
  return <section ref={anchor} tabIndex={-1}>
    <div className="detail-heading">
      <h3>Histórico</h3>
      {selected ? <button className="crm-secondary" onClick={() => setSelected("")}>Ver histórico completo</button> : <select aria-label="Tipo de atividade" value={kind} onChange={(event) => {
        setBefore(null);
        setKind(event.target.value);
      }}>
        <option value="">Todas as atividades</option>
        {[...new Set([...kinds, "Cadastro", "Atualização", "Contato", "Venda ganha", "Perda", "Retorno agendado"])].map((item) =>
          <option key={item}>{item}</option>)}
      </select>}
    </div>
    {loading ? <p role="status">Carregando histórico…</p> : error ? <p role="alert">{error}</p> : <>
      {result?.entries.length ? result.entries.map((activity) => <div className="crm-event" key={activity.id}>
        <b>{activity.kind}</b>
        <small>{new Date(activity.at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })} · {memberName(state, activity.author)}</small>
        <p>{activity.note}</p>
        {activity.scheduledFor && <small>Retorno em {dateLabel(activity.scheduledFor)}</small>}
      </div>) : <p>Nenhuma atividade para este filtro.</p>}
      {before && <button className="crm-secondary" onClick={() => setBefore(null)}>Mais recentes</button>}
      {result?.next != null && <button className="crm-secondary" onClick={() => setBefore(result.next)}>Mais antigas</button>}
    </>}
  </section>;
}
export function Detail({
  d,
  s,
  close,
  refresh,
  action,
  event,
}: {
  d: Deal;
  s: State;
  close: () => void;
  refresh: () => Promise<void>;
  action: (v: FormKind) => void;
  event?: string;
}) {
  const ref = useWorkspaceDialog("#detail-name");
  const facts = (rows: [string, string][]) => (
    <dl className="crm-facts">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v || "A definir"}</dd>
        </div>
      ))}
    </dl>
  );
  const canEdit = d.status === "Aberto" && !d.archivedAt;
  const hand = s.handoffs.find((x) => x.deal === d.id);
  const accountUrl = hand && "/carteira?" + new URLSearchParams({ vista: "contas", conta: hand.company });
  const contacts = s.contacts.filter(
    (x) =>
      x.id === d.contact ||
      s.people.some((p) => p.deal === d.id && p.contact === x.id),
  );
  return (
    <dialog
      ref={ref}
      className="crm-detail"
      aria-labelledby="detail-name"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <FormHeading id="detail-name" icon={Building2} title={dealName(s, d)}
        description={`CRM · ${d.stage} · ${d.status}${d.archivedAt ? " · Cliente na Lixeira" : ""}`} close={close} />
      <div className="detail-body">
        {canEdit && <div className="hub-drawer-actions" aria-label="Ações da oportunidade">
          <button className="crm-primary" onClick={() => action("return")}><Phone size={18} aria-hidden="true" />Registrar retorno</button>
          <button className="crm-secondary" onClick={() => action("schedule")}><CalendarDays size={18} aria-hidden="true" />Definir retorno</button>
          <button className="crm-secondary" onClick={() => action("edit")}><Pencil size={18} aria-hidden="true" />Editar</button>
        </div>}
        <section className="hub-drawer-context">
          <h3>Próximo passo</h3>
          <p>{d.next || "Nenhum próximo passo definido."}</p>
          {facts([["Data do retorno", dateLabel(d.due)], ["Responsável", memberName(s, d.owner)]])}
        </section>
        {hand && (
          <section>
            <div className="detail-heading"><h3>Passagem para atendimento</h3>
              <a className="crm-primary" href={accountUrl || undefined}>Abrir ficha do cliente <ArrowRight size={15} /></a>
            </div>
            {facts([
              ["Escopo vendido", hand.scope],
              ["Condições", hand.terms],
              ["Atendimento", memberName(s, hand.lead)],
              ["Primeiro compromisso", hand.first],
              ["Data", dateLabel(hand.date)],
            ])}
          </section>
        )}
        {d.reason && (
          <section>
            <h3>Motivo da perda</h3>
            <p>{d.reason}</p>
          </section>
        )}
        <section>
          <h3>Dados comerciais</h3>
          {d.proposalUrl && <a className="operation-action" href={d.proposalUrl} target="_blank" rel="noreferrer">Ver proposta{d.status === "Ganho" ? " aceita" : ""} <ArrowUpRight size={15} /></a>}
          {facts([
            ["Serviço", d.service],
            ["Origem", d.source],
            ["Mensalidade", money(d.monthly)],
            ["Valor pontual", money(d.once)],
            ["Objetivo", d.goal],
          ])}
        </section>
        <section>
          <div className="detail-heading">
            <h3>Contatos</h3>
            {canEdit && (
              <button onClick={() => action("contact")}>
                Vincular contato
              </button>
            )}
          </div>
          {contacts.length ? (
            contacts.map((c) => (
              <Contact
                key={c.id}
                person={c}
                primary={c.id === d.contact}
                refresh={refresh}
                readOnly={!!d.archivedAt}
              />
            ))
          ) : (
            <p>Nenhum contato vinculado.</p>
          )}
        </section>
        {!d.archivedAt && <ContextPanel record={{kind:"deal",id:d.id,scope:""}}/>}
        <ActivityHistory key={d.id + (event || "")} deal={d} state={s} event={event} />
        {canEdit && (
          <details className="hub-drawer-more">
            <summary>Encerrar oportunidade <ChevronDown size={16} aria-hidden="true" /></summary>
            <div className="close-deal">
              <button className="crm-secondary" onClick={() => action("won")}>Marcar como ganho</button>
              <button className="crm-secondary" onClick={() => action("lost")}>Registrar perda</button>
            </div>
          </details>
        )}
      </div>
    </dialog>
  );
}
