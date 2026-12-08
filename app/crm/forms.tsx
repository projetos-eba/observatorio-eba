"use client";
import { useDeferredValue, useId, useState } from "react";
import { ArrowRight, CalendarDays, Handshake, Mail, MessageCircle, Phone, UsersRound } from "lucide-react";
import {
  today,
  offsetDay,
  normalize,
  stages,
  type Deal,
  type State,
} from "./model";
import { PhoneField } from "./phone-field";
import { normalizePhone } from "./phone";
import { FormHeading, SelectionCards, useWorkspaceDialog } from "../workspace/form-patterns";
import { readFormDraft, storeFormDraft } from "../workspace/drafts";
import { contextUrl } from "../projetos/context-panel";
import type { ContextData } from "../projetos/model";
import { useWorkspaceQuery } from "../workspace/use-query";
import { blankDetails, criteria, type Interaction } from "./p06-model";
export type FormKind =
  | "edit"
  | "return"
  | "schedule"
  | "contact"
  | "won"
  | "lost";
const titles = {
  edit: "Editar oportunidade",
  return: "Registrar interação comercial",
  schedule: "Definir retorno",
  contact: "Vincular contato",
  won: "Passar para atendimento",
  lost: "Registrar perda",
};
type Fields = Record<string, string>;
const interactionKinds = [
  { value: "Reunião", label: "Reunião", icon: CalendarDays },
  { value: "Ligação", label: "Ligação", icon: Phone },
  { value: "WhatsApp", label: "Mensagem", icon: MessageCircle },
  { value: "E-mail", label: "E-mail", icon: Mail },
];
function isCurrency(value: string) {
  return !value || /^(\d{1,3}(\.\d{3})+|\d+)(,\d{1,2})?$/.test(value);
}

function toCents(value: string) {
  return value ? Math.round(Number(value.replaceAll(".", "").replace(",", ".")) * 100) : null;
}
function formatCents(v: number | null | undefined) {
  return v == null ? "" : (v / 100).toFixed(2).replace(".", ",");
}
export function CrmForm({
  action,
  deal,
  scheduleDate,
  state,
  close,
  saved,
  refresh,
}: {
  action: FormKind;
  deal?: Deal;
  scheduleDate?: string;
  state: State;
  close: () => void;
  saved: (id: string) => Promise<void>;
  refresh: () => Promise<void>;
}) {
  const draftKey = `hub:p02:crm:${state.me}:${action}:${deal?.id || "new"}:${deal?.revision || 0}`;
  const [initialDraft] = useState(() => readFormDraft(draftKey));
  const [draftSaved, setDraftSaved] = useState(!!initialDraft);
  const titleId = useId();
  const companyListId = useId();
  const errorId = useId();
  const panel = useWorkspaceDialog("h2");
  const [stable] = useState(() => ({
    requestId: initialDraft?.requestId || crypto.randomUUID(),
    deal: deal?.id || initialDraft?.id || crypto.randomUUID(),
    revision: deal?.revision || 0,
  }));
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [conflict, setConflict] = useState(false);
  const [f, setF] = useState<Fields>(() => ({
    company: state.companies.find((x) => x.id === deal?.company)?.name || "",
    contact: action === "contact" ? "" : deal?.contact || "",
    name: "",
    email: "",
    phone: "",
    source: deal?.source || "",
    stage: deal?.stage || "Entrada",
    owner: deal?.owner || state.me,
    service: deal?.service || "",
    proposalUrl: deal?.proposalUrl || "",
    goal: deal?.goal || "",
    monthly: formatCents(deal?.monthly),
    once: formatCents(deal?.once),
    next: action === "return" ? "" : deal?.next || "",
    due: action === "return" ? "" : scheduleDate || deal?.due || "",
    kind: "Reunião",
    proof: "",
    title: deal?.details?.title || "",
    salesNotes: deal?.details?.notes || "",
    scenario: deal?.details?.scenario || "",
    outcome: deal?.details?.outcome || "",
    note: "",
    lead: deal?.owner || state.me,
    scope: deal?.service || "",
    terms: deal?.details?.payment || "",
    first: deal?.next || "",
    date: deal?.due && deal.due >= today() ? deal.due : "",
    reason: "",
    ...initialDraft?.fields,
  }));
  const [interaction, setInteraction] = useState<Interaction>(() => ({
    happened: today(), result: "Pendente", objection: "", participants: deal?.contact ? [deal.contact] : [], task: false, project: "",
  }));
  const [projectQuery, setProjectQuery] = useState("");
  const [projectLabel, setProjectLabel] = useState("");
  const deferredProjectQuery = useDeferredValue(projectQuery);
  const context = useWorkspaceQuery<ContextData>(action === "return" && deal?.company
    ? contextUrl({ kind: "deal", id: deal.id, scope: "" }, deferredProjectQuery ? { q: deferredProjectQuery } : {}) : "", "Contexto indisponível.");
  const projectOptions = deferredProjectQuery.trim().length >= 2
    ? context.data?.candidates ?? []
    : context.data?.relations.filter((link) => link.linked).map((link) => link.item) ?? [];
  const [confirmed, setConfirmed] = useState(false);
  function persist(fields: Fields) {
    setDraftSaved(storeFormDraft(draftKey, { fields, step: 0, requestId: stable.requestId, id: stable.deal }));
  }
  const change = (key: string, value: string) => {
    const fields = { ...f, [key]: value };
    setF(fields);
    setError("");
    persist(fields);
  };
  const input = (
    k: string,
    label: string,
    opt: {
      type?: string;
      required?: boolean;
      wide?: boolean;
      multiline?: boolean;
      list?: string;
      readOnly?: boolean;
    } = {},
  ) => (
    <label className={opt.wide ? "cw" : ""}>
      {label}
      {opt.required ? " *" : ""}
      {opt.multiline ? (
        <textarea
          name={k}
          value={f[k]}
          onChange={(e) => change(k, e.target.value)}
          required={opt.required}
          rows={3}
          maxLength={4000}
        />
      ) : (
        <input
          name={k}
          type={opt.type || "text"}
          value={f[k]}
          onChange={(e) => change(k, e.target.value)}
          required={opt.required}
          readOnly={opt.readOnly}
          list={opt.list}
          maxLength={["next", "first", "goal"].includes(k) ? 4000 : k === "proposalUrl" ? 2048 : 240}
          inputMode={["monthly", "once"].includes(k) ? "decimal" : undefined}
        />
      )}
    </label>
  );
  const select = (
    k: string,
    label: string,
    options: { id: string; name: string }[],
    required = false,
  ) => (
    <label>
      {label}
      {required ? " *" : ""}
      <select
        name={k}
        value={f[k]}
        required={required}
        onChange={(e) => change(k, e.target.value)}
      >
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
    </label>
  );
  const contact = state.contacts.find((x) => x.id === f.contact);
  const phone = normalizePhone(f.phone);
  const nameQuery = normalize(f.name);
  const matches = state.contacts.filter(
    (x) =>
      (f.email.trim() &&
        x.email.toLowerCase() === f.email.trim().toLowerCase()) ||
      (phone && normalizePhone(x.phone) === phone) ||
      (nameQuery.length >= 3 && normalize(x.name).includes(nameQuery)),
  ).slice(0, 5);
  const people = (
    <>
      {state.contacts.length > 0 && (
        <label className="cw">
          Contato principal{action === "contact" ? " ou adicional" : ""}
          <select
            value={f.contact}
            onChange={(e) => change("contact", e.target.value)}
          >
            <option value="">Digitar novo contato</option>
            {state.contacts.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name} · {x.email || x.phone || "sem canal"}
              </option>
            ))}
          </select>
        </label>
      )}
      {contact ? (
        <div className="cw contact-pill">
          <UsersRound size={16} />
          {contact.name} · {contact.phone || contact.email || "Canal a definir"}
        </div>
      ) : (
        <>
          {input("name", "Nome do contato", {
            required: action === "contact" || action === "won",
            wide: true,
          })}
          <PhoneField initial={f.phone} onChange={(value) => change("phone", value)} />
          {input("email", "E-mail", { type: "email" })}
          {matches.length > 0 && (
            <div className="cw match" aria-live="polite">
              Contatos existentes{" "}
              {matches.map((x) => (
                <button
                  type="button"
                  key={x.id}
                  onClick={() => change("contact", x.id)}
                >
                  Usar {x.name}
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </>
  );
  const followDate = (
    <div className="follow-date">
      {input("due", "Data do retorno", { type: "date", required: action === "schedule" })}
      <div role="group" aria-label="Escolher data de retorno">
        {[
          [0, "Hoje"],
          [1, "Amanhã"],
          [7, "Em 7 dias"],
        ].map(([n, label]) => {
          const date = offsetDay(today(), Number(n));
          return (
            <button
              type="button"
              key={n}
              aria-pressed={f.due === date}
              onClick={() => change("due", date)}
            >
              {label}
            </button>
          );
        })}
      </div>
    </div>
  );
  const companies = (
    <>
      {input("company", "Empresa", {
        wide: true,
        list: companyListId,
        required: action === "won",
        readOnly: action === "won" && !!deal?.company,
      })}
      <datalist id={companyListId}>
        {state.companies.map((x) => (
          <option key={x.id} value={x.name} />
        ))}
      </datalist>
    </>
  );
  const financial = (
    <>
      {input("monthly", "Mensalidade (R$)")}
      {input("once", "Valor pontual (R$)")}
    </>
  );
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || conflict) return;
    const keys = {
      edit: [
        "company",
        "contact",
        "name",
        "phone",
        "email",
        "source",
        "stage",
        "proof",
        "owner",
        "goal",
        "service",
        "proposalUrl",
        "monthly",
        "once",
        "next",
        "due",
      ],
      contact: ["contact", "name", "phone", "email"],
      return: ["kind", "note", "next", "due"],
      schedule: ["next", "due"],
      won: [
        "company",
        "contact",
        "name",
        "phone",
        "email",
        "goal",
        "scope",
        "proposalUrl",
        "terms",
        "monthly",
        "once",
        "lead",
        "first",
        "date",
      ],
      lost: ["reason"],
    }[action];
    const values: Record<string, string | number | null> = {};
    for (const k of keys) {
      const v = f[k].trim();
      if (k === "once" || k === "monthly") {
        if (!isCurrency(v) || Number(toCents(v)) > 999999999999) {
          setError("Informe o valor em reais, por exemplo 1.250,00.");
          return;
        }
        values[k] = toCents(v);
      } else values[k] = v;
    }
    setBusy(true);
    setError("");
    const updates = {
      ...values,
      ...(action === "return" ? { interaction } : {}),
      ...(action === "won" ? { confirmed } : {}),
    };
    const details = action === "edit" && f.title.trim() ? { ...(deal?.details ?? blankDetails()), title: f.title.trim(), notes: f.salesNotes, scenario: f.scenario, outcome: f.outcome } : undefined;
    try {
      const res = await fetch("/api/crm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...stable, action, values: updates, ...(details ? { details } : {}) }),
      });
      const body = (await res.json()) as {
        id: string;
        error?: string;
        contactId?: string;
      };
      if (!res.ok) {
        if (res.status === 409) {
          setConflict(true);
          await refresh();
        } else if (body.contactId) {
          await refresh();
          const fields = { ...f, contact: body.contactId };
          setF(fields);
          persist(fields);
        }
        throw Error(body.error || "Verifique os campos e tente novamente.");
      }
      storeFormDraft(draftKey, null);
      await saved(body.id);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Não foi possível confirmar. Tente novamente.",
      );
      setBusy(false);
    }
  }
  return (
    <dialog
      className={"crm-modal" + (action === "return" ? " p06-interaction" : "")}
      ref={panel}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      aria-labelledby={titleId}
    >
      <FormHeading id={titleId} icon={Handshake} title={titles[action]}
        description={action === "return" ? "Registre a conversa e combine o próximo passo." : undefined} close={close} busy={busy} />
      <form onSubmit={submit} aria-busy={busy} aria-describedby={error ? errorId : undefined}>
        <fieldset className="crm-fields" disabled={busy || conflict}>
          {action === "edit" && (
            <>
              {companies}
              {input("title", "Título da oportunidade", { wide: true })}
              {people}
              {input("source", "Origem")}
              {input("service", "Serviço")}
              {input("proposalUrl", "Link da proposta (HTTPS)", { type: "url", wide: true })}
              {select(
                "stage",
                "Etapa",
                stages.map((x) => ({ id: x, name: x })),
              )}
              {f.stage !== deal?.stage && <div className="cw p06-panel p06-stack" data-eba-surface="soft-light">
                <p>{criteria[f.stage as keyof typeof criteria]}</p>
                {input("proof", "Evidência da etapa e motivo de salto, quando houver", { required: true, multiline: true })}
              </div>}
              {select("owner", "Responsável", state.admin ? state.members : state.members.filter((item) => item.id === f.owner))}
              {input("goal", "Objetivo comercial", {
                wide: true,
                multiline: true,
              })}
              {financial}
              {deal?.details && <details className="cw p06-disclosure"><summary>Diagnóstico e observações</summary>
                {input("scenario", "Cenário atual", { wide: true, multiline: true })}
                {input("outcome", "Resultado esperado", { wide: true, multiline: true })}
                {input("salesNotes", "Observações", { wide: true, multiline: true })}
              </details>}
              {input("next", "Próximo passo")}
              {followDate}
            </>
          )}
          {action === "contact" && people}
          {action === "return" && <>
            <div className="cw p06-panel" data-eba-surface="soft-light">
              <p><strong>{deal?.title || state.companies.find((item) => item.id === deal?.company)?.name || "Oportunidade"}</strong></p>
              <p className="p06-help">{deal?.service} · {deal?.stage}</p>
              <SelectionCards compact legend="Tipo de interação" items={interactionKinds} value={f.kind} onChange={(kind) => change("kind", kind)} />
            </div>
            <label>Data da interação <input type="date" max={today()} required value={interaction.happened}
              onChange={(event) => setInteraction({ ...interaction, happened: event.target.value })} /></label>
            <details className="p06-disclosure">
              <summary>Participantes ({interaction.participants.length})</summary>
              {state.contacts.filter(({ id }) => id === deal?.contact || state.people.some((person) => person.deal === deal?.id && person.contact === id)).map(({ id, name }) =>
                <label key={id} className="p06-checkbox"><input type="checkbox" checked={interaction.participants.includes(id)} onChange={(event) => {
                  setInteraction({ ...interaction, participants: event.target.checked ? [...interaction.participants, id].slice(0, 12) : interaction.participants.filter((person) => person !== id) });
                }} />{name}</label>)}
            </details>
            {input("note", "Resumo da conversa", { wide: true, multiline: true, required: true })}
            <label>Resultado <select value={interaction.result} onChange={(event) => setInteraction({ ...interaction, result: event.target.value as Interaction["result"] })}>
              <option>Avançou</option><option>Neutro</option><option>Recusou</option><option>Pendente</option>
            </select></label>
            <label>Objeção {interaction.result === "Recusou" ? "(obrigatória)" : "(opcional)"}
              <input maxLength={500} required={interaction.result === "Recusou"} value={interaction.objection} onChange={(event) => setInteraction({ ...interaction, objection: event.target.value })} /></label>
            {input("next", "Próxima ação", { required: true })}
            {followDate}
            {deal?.company && <details className="cw p06-disclosure">
              <summary>Vincular projeto à interação (opcional)</summary>
              <label>Pesquisar projeto <input type="search" value={projectQuery} placeholder="Digite pelo menos duas letras" maxLength={120}
                onChange={(event) => { setProjectQuery(event.target.value); setInteraction({ ...interaction, project: "" }); setProjectLabel(""); }} /></label>
              <label>Projeto da conta <select aria-label="Projeto da conta" value={interaction.project} onChange={(event) => {
                setProjectLabel(event.target.selectedOptions[0]?.textContent ?? "");
                setInteraction({ ...interaction, project: event.target.value });
              }}><option value="">Sem projeto</option>
                {interaction.project && !projectOptions.some((item) => item.id === interaction.project) && <option value={interaction.project}>{projectLabel}</option>}
                {projectOptions.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
              </select></label>
            </details>}
            {deal?.company && state.accounts.some((row) => row.company === deal.company) && <label className="cw p06-checkbox">
              <input type="checkbox" checked={interaction.task} onChange={(event) => setInteraction({ ...interaction, task: event.target.checked })} /> Criar tarefa de follow-up em Execução
            </label>}
          </>}
          {action === "schedule" && (
            <>
              {input("next", "Próximo passo", { required: true, wide: true })}
              {followDate}
            </>
          )}
          {action === "lost" &&
            input("reason", "Motivo da perda", {
              required: true,
              wide: true,
              multiline: true,
            })}
          {action === "won" && (
            <>
              <label className="cw p06-checkbox"><input type="checkbox" required checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /> Contratação formalmente confirmada</label>
              {companies}
              {people}
              {input("scope", "Escopo vendido", {
                required: true,
                wide: true,
                multiline: true,
              })}
              {input("proposalUrl", "Link da proposta aceita (HTTPS)", { type: "url", wide: true })}
              {input("goal", "Objetivo contratado", {
                required: true,
                wide: true,
              })}
              {financial}
              {input("terms", "Condições comerciais", {
                required: true,
                wide: true,
              })}
              {select(
                "lead",
                "Responsável pelo atendimento",
                state.members,
                true,
              )}
              {input("date", "Data do compromisso", {
                required: true,
                type: "date",
              })}
              {input("first", "Primeiro compromisso", {
                wide: true,
                required: true,
              })}
            </>
          )}
        </fieldset>
        <footer>
          {error && (
            <p id={errorId} className="crm-error" role="alert">
              {error}
            </p>
          )}
          {draftSaved && <p className="hub-draft-note" role="status">Rascunho salvo nesta aba</p>}
          <div>
            <button
              type="button"
              className="crm-secondary"
              onClick={close}
              disabled={busy}
            >
              {conflict ? "Voltar à ficha" : draftSaved ? "Fechar e continuar depois" : "Cancelar"}
            </button>
            {draftSaved && !busy && !conflict && <button type="button" className="hub-quiet" onClick={() => {
              storeFormDraft(draftKey, null);
              close();
            }}>Descartar rascunho</button>}
            <button className="crm-primary" disabled={busy || conflict}>
              {busy
                ? "Salvando…"
                : action === "won"
                    ? "Confirmar venda ganha"
                    : action === "return" ? "Registrar interação" : "Salvar"}
              <ArrowRight size={15} />
            </button>
          </div>
        </footer>
      </form>
    </dialog>
  );
}
