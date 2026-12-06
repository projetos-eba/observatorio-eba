"use client";
import { useEffect, useId, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, ChartNoAxesCombined, Handshake, Layers3, Monitor, Target, UsersRound } from "lucide-react";
import {
  today,
  offsetDay,
  normalize,
  stages,
  kinds,
  money,
  dateLabel,
  type Deal,
  type State,
} from "./model";
import { PhoneField } from "./phone-field";
import { normalizePhone } from "./phone";
import { FormHeading, FormProgress, FormSteps, SelectionCards, useWorkspaceDialog } from "../workspace/form-patterns";
import { readFormDraft, storeFormDraft } from "../workspace/drafts";
export type FormKind =
  | "create"
  | "edit"
  | "return"
  | "schedule"
  | "contact"
  | "won"
  | "lost";
const titles = {
  create: "Nova oportunidade",
  edit: "Editar oportunidade",
  return: "Registrar retorno",
  schedule: "Definir retorno",
  contact: "Vincular contato",
  won: "Passar para atendimento",
  lost: "Registrar perda",
};
type Fields = Record<string, string>;
const steps = ["Oportunidade", "Necessidade", "Proposta", "Revisão"] as const;
const descriptions = [
  "Identifique a empresa ou a pessoa de contato e a origem.",
  "Registre o que o cliente precisa e qual trabalho está em discussão.",
  "Quando disponíveis, informe os valores, a proposta e o próximo contato.",
  "Confira os dados antes de registrar a oportunidade no CRM.",
];
const templates = [
  { value: "Conteúdo", label: "Conteúdo", icon: Monitor },
  { value: "Performance", label: "Performance", icon: ChartNoAxesCombined },
  { value: "Estratégia", label: "Estratégia", icon: Target },
  { value: "Projeto completo", label: "Projeto completo", icon: Layers3 },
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
  state,
  close,
  saved,
  refresh,
}: {
  action: FormKind;
  deal?: Deal;
  state: State;
  close: () => void;
  saved: (id: string) => Promise<void>;
  refresh: () => Promise<void>;
}) {
  const creating = action === "create";
  const draftKey = `hub:p02:crm:${state.me}:${action}:${deal?.id || "new"}:${deal?.revision || 0}`;
  const [initialDraft] = useState(() => readFormDraft(draftKey));
  const [step, setStep] = useState(initialDraft?.step ?? 0);
  const [draftSaved, setDraftSaved] = useState(!!initialDraft);
  const titleId = useId();
  const companyListId = useId();
  const errorId = useId();
  const panel = useWorkspaceDialog("h2");
  const stepHeading = useRef<HTMLHeadingElement>(null);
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
    due: action === "return" ? "" : deal?.due || "",
    kind: "WhatsApp",
    note: "",
    lead: deal?.owner || state.me,
    scope: deal?.service || "",
    terms: "",
    first: deal?.next || "",
    date: deal?.due && deal.due >= today() ? deal.due : "",
    reason: "",
    ...initialDraft?.fields,
  }));
  useEffect(() => {
    if (creating && document.activeElement?.id !== titleId) stepHeading.current?.focus();
  }, [creating, step, titleId]);
  function persist(fields: Fields, nextStep: number) {
    setDraftSaved(storeFormDraft(draftKey, { fields, step: nextStep, requestId: stable.requestId, id: stable.deal }));
  }
  function go(nextStep: number) {
    persist(f, nextStep);
    setError("");
    setStep(nextStep);
  }
  const change = (k: string, v: string) => {
    const fields = { ...f, [k]: v };
    setF(fields);
    setError("");
    persist(fields, step);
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
      {action !== "create" && state.contacts.length > 0 && (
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
          {action === "create" && <button type="button" onClick={() => change("contact", "")}>Alterar contato</button>}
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
    if (creating && step < steps.length - 1) {
      if (step === 0 && !f.company.trim() && !f.name.trim() && !f.contact) {
        setError("Informe uma empresa ou um contato para começar.");
        panel.current?.querySelector<HTMLInputElement>('input[name="company"]')?.focus();
        return;
      }
      if (step === 0 && !contact && (((f.email || f.phone) && !f.name.trim()) || normalizePhone(f.phone) === null)) {
        setError("Informe o nome do contato e confira o telefone.");
        panel.current?.querySelector<HTMLInputElement>('input[name="name"]')?.focus();
        return;
      }
      if (step === 2 && f.due && !f.next.trim()) {
        setError("Descreva o próximo passo para a data escolhida.");
        panel.current?.querySelector<HTMLInputElement>('input[name="next"]')?.focus();
        return;
      }
      if (step === 2 && f.proposalUrl && !f.proposalUrl.trim().startsWith("https://")) {
        setError("Use um link HTTPS para a proposta.");
        panel.current?.querySelector<HTMLInputElement>('input[name="proposalUrl"]')?.focus();
        return;
      }
      if (step === 2) {
        const invalidAmount = ["monthly", "once"].find((key) => !isCurrency(f[key].trim()) || Number(toCents(f[key].trim())) > 999999999999);
        if (invalidAmount) {
          setError("Informe um valor em reais entre 0 e 9.999.999.999,99.");
          panel.current?.querySelector<HTMLInputElement>(`input[name="${invalidAmount}"]`)?.focus();
          return;
        }
      }
      go(step + 1);
      return;
    }
    const keys = {
      create: [
        "company",
        "contact",
        "name",
        "phone",
        "email",
        "source",
        "service",
        "goal",
        "monthly",
        "once",
        "proposalUrl",
        "next",
        "due",
      ],
      edit: [
        "company",
        "contact",
        "name",
        "phone",
        "email",
        "source",
        "stage",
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
    if (
      action === "create" &&
      !f.company.trim() &&
      !f.name.trim() &&
      !f.contact
    ) {
      go(0);
      setError("Informe uma empresa ou um contato para começar.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/crm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...stable, action, values }),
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
          persist(fields, 0);
          if (creating) setStep(0);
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
      className={"crm-modal" + (action === "create" ? " operation-create-modal" : "")}
      ref={panel}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      aria-labelledby={titleId}
    >
      <FormHeading id={titleId} icon={Handshake} title={titles[action]}
        description={creating ? "Cadastre e qualifique uma oportunidade comercial." : undefined} close={close} busy={busy} />
      <form onSubmit={submit} aria-busy={busy} aria-describedby={error ? errorId : undefined}>
        {creating && <div className="hub-wizard-progress">
          <FormSteps title="Etapas da oportunidade" steps={steps} current={step} />
          <FormProgress current={step} count={steps.length} />
        </div>}
        {creating && <div className="hub-wizard-step">
          <h3 ref={stepHeading} tabIndex={-1}>{step + 1}. {steps[step]}</h3>
          <p>{descriptions[step]}</p>
        </div>}
        <fieldset className="crm-fields" disabled={busy || conflict}>
          {creating && step === 0 && <>
            {companies}
            {people}
            <div className="cw">
              {select("source", "Origem", [
                { id: "", name: "Selecione a origem" },
                ...["Indicação", "WhatsApp", "Prospecção", "Site", "Evento", "Ex-cliente", "Outra"].map((name) => ({ id: name, name })),
              ])}
            </div>
          </>}
          {creating && step === 1 && <>
            <SelectionCards legend="Sugestões de serviço" items={templates} compact value={f.service}
              onChange={(service) => change("service", service)} />
            {input("service", "Serviço ou escopo", { wide: true })}
            {input("goal", "Objetivo comercial", { wide: true, multiline: true })}
          </>}
          {creating && step === 2 && <>
            {financial}
            {input("proposalUrl", "Link da proposta (HTTPS)", { type: "url", wide: true })}
            {input("next", "Próximo passo", { wide: true })}
            {followDate}
          </>}
          {creating && step === 3 && <div className="cw hub-review">
            {[
              [f.company || contact?.name || f.name, [f.company && (contact?.name || f.name), f.source].filter(Boolean).join(" · ")],
              [f.service, f.goal],
              [[f.monthly && `${money(toCents(f.monthly))}/mês`, f.once && `${money(toCents(f.once))} pontual`].filter(Boolean).join(" · "),
                [f.next, f.due && dateLabel(f.due), f.proposalUrl].filter(Boolean).join(" · ")],
            ].map(([summary, extra], index) => <section key={steps[index]}>
              <Check size={19} aria-hidden="true" />
              <div><b>{steps[index]}</b><p>{summary || "Sem dados adicionais"}{extra && <> · {extra}</>}</p></div>
              <button type="button" className="crm-secondary" onClick={() => go(index)} aria-label={`Editar ${steps[index].toLowerCase()}`}>Editar</button>
            </section>)}
          </div>}
          {action === "edit" && (
            <>
              {companies}
              {people}
              {input("source", "Origem")}
              {input("service", "Serviço")}
              {input("proposalUrl", "Link da proposta (HTTPS)", { type: "url", wide: true })}
              {select(
                "stage",
                "Etapa",
                stages.map((x) => ({ id: x, name: x })),
              )}
              {select("owner", "Responsável", state.members)}
              {input("goal", "Objetivo comercial", {
                wide: true,
                multiline: true,
              })}
              {financial}
              {input("next", "Próximo passo")}
              {followDate}
            </>
          )}
          {action === "contact" && people}
          {action === "return" && (
            <>
              {select(
                "kind",
                "Tipo de interação",
                kinds.map((x) => ({ id: x, name: x })),
              )}
              {input("note", "Último combinado", {
                wide: true,
                multiline: true,
                required: true,
              })}
              {input("next", "Próximo passo")}
              {followDate}
            </>
          )}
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
          {(creating || draftSaved) && <p className="hub-draft-note" role="status">{draftSaved ? "Rascunho salvo nesta aba" : "O CRM só recebe os dados ao confirmar."}</p>}
          <div>
            {creating && step > 0 && !conflict && <button type="button" className="crm-secondary" onClick={() => go(step - 1)} disabled={busy}><ArrowLeft size={15} /> Voltar</button>}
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
                : action === "create"
                  ? step < steps.length - 1 ? "Avançar" : "Criar oportunidade"
                  : action === "won"
                    ? "Confirmar venda ganha"
                    : "Salvar"}
              <ArrowRight size={15} />
            </button>
          </div>
        </footer>
      </form>
    </dialog>
  );
}
