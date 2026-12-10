"use client";

import { useState } from "react";
import { ArrowRight, CalendarDays, Check, ClipboardList, FileText, Gavel, Link2, ListChecks, MessageSquare, Plus, Target, UsersRound } from "lucide-react";
import { AccentSurface } from "../workspace/accent-surface";
import { businessDay, normalize } from "../crm/model";
import { Dialog, EditableActions, Members } from "./p10-plans";
import { P10Panel, Stages } from "./p10-portfolio";
import { commitP10, useDraft } from "./p10-data";
import { blankMinute, p10Url, type ClientRecord, type Commitment, type Minute, type P10Data } from "./p10-model";
import { dateLabel, monday, offsetDay, profileFor, today, weekLabel, type Account, type Portfolio } from "./model";
import { nameOf } from "./views";
import type { Modal } from "./forms";

const minuteUrl = (id: string) => "/carteira?" + new URLSearchParams({ vista: "atas", ata: id });
const minuteStatuses: Minute["status"][] = ["Rascunho", "Concluída", "Precisa revisar"];

export function MinutesDesk({ data, p10, selected, refresh, show, account }: {
  data: Portfolio; p10: P10Data; selected?: string; refresh: () => void; show: (modal: Modal) => void; account?: Account;
}) {
  const [query, setQuery] = useState("");
  const [period, setPeriod] = useState("");
  const [status, setStatus] = useState("");
  const [owner, setOwner] = useState("");
  const [company, setCompany] = useState(account?.company || data.accounts[0]?.company || "");
  const [creating, setCreating] = useState(false);
  const records = p10.records.minute.filter((r) => !account || account.company === r.company);
  const current = records.find((r) => r.id === selected);
  const selectedAccount = data.accounts.find((a) => a.company === (current?.company || company));
  if (current && selectedAccount) return <MinuteEditor key={current.id + ":" + current.revision} record={current}
    account={selectedAccount} data={data} p10={p10} refresh={refresh} show={show} />;
  const rows = records.filter((r) => {
    const a = data.accounts.find((a) => a.company === r.company);
    return (!status || r.data.status === status) && (!period || r.data.day.startsWith(period)) &&
      (!owner || r.data.owner === owner) && normalize(r.data.title + " " + (a?.name || "")).includes(normalize(query));
  }).sort((a, b) => (b.data.day || b.at).localeCompare(a.data.day || a.at));
  const active = records.filter((r) => r.data.status !== "Rascunho");
  const revisions = active.filter((r) => r.data.nextReview >= today()).sort((a, b) => a.data.nextReview.localeCompare(b.data.nextReview));
  const week = monday(today());
  const end = offsetDay(week, 6);
  const weekly = active.filter((r) => r.data.nextReview >= week && r.data.nextReview <= end);
  const meetings = active.filter((r) => r.data.day >= week && r.data.day <= end);
  const pending = data.decisions.filter((d) => d.status === "Aberta" && (!account || d.company === account.company)).length;
  return <div className="p10-minutes-desk">
    {selected && !current && !/^\d{4}-\d{2}-\d{2}$/.test(selected) && <p className="operation-empty" role="status">Ata indisponível para esta conta.</p>}
    <div className="p10-board-controls">
      <label>Buscar atas<input type="search" placeholder="Cliente ou título" value={query} onChange={(e) => setQuery(e.target.value)} /></label>
      <label>Período<input type="month" value={period} onChange={(e) => setPeriod(e.target.value)} /></label>
      <label>Responsável<select value={owner} onChange={(e) => setOwner(e.target.value)}><option value="">Todos</option>
        {data.members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
      <label>Status<select value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Todos</option>
        {minuteStatuses.map((s) => <option key={s}>{s}</option>)}</select></label>
      <button type="button" className="crm-primary" disabled={!data.accounts.length} onClick={() => setCreating(true)}><Plus size={16} /> Nova ata</button>
    </div>
    <div className="p10-minute-columns">
      <P10Panel title={`Atas de clientes (${rows.length})`} icon={FileText} className="p10-minutes-list">
        {rows.length ? rows.map((r) => {
          const linked = new Set(p10.decisions.filter((d) => d.minute === r.id).map((d) => d.decision));
          return <a key={r.id} className="p10-minute-card" href={minuteUrl(r.id)}>
            <span className="p10-icon"><FileText size={20} /></span>
            <span><b>{r.data.title || "Ata sem título"}</b><small>{data.accounts.find((a) => a.company === r.company)?.name} · {dateLabel(r.data.day)}</small></span>
            <span className="p10-badge" data-status={r.data.status}>{r.data.status}</span>
            <p>{r.data.objective || "Objetivo a preencher"}</p>
            <small><Gavel size={15} /> {linked.size} decisões</small>
            <small><ListChecks size={15} /> {r.data.actions.filter((a) => !a.done && a.taskStatus !== "Concluída").length} pendências</small>
            {r.data.nextReview && <small><CalendarDays size={15} /> Revisão em {dateLabel(r.data.nextReview)}</small>}
          </a>;
        }) : <p className="operation-empty">Nenhuma ata com os filtros atuais.</p>}
      </P10Panel>
      <aside className="p10-stack">
        <P10Panel title="Revisões da semana" icon={CalendarDays}><p>{weekLabel(week)}</p>
          <strong>{weekly.length} revisões previstas</strong><p>{meetings.filter((r) => r.data.status === "Concluída").length} reuniões concluídas na semana</p>
          {weekly.length > 0 && <ul className="p10-rows">{weekly.map((r) => <li key={r.id}><a href={minuteUrl(r.id)}>{r.data.title}<small>{dateLabel(r.data.nextReview)}</small></a></li>)}</ul>}
        </P10Panel>
        <P10Panel title="Decisões pendentes" icon={Target}><strong>{pending} decisões em aberto</strong>
          <p><a className="operation-action" href="/carteira?vista=pauta">Ver decisões <ArrowRight size={15} /></a></p></P10Panel>
        <P10Panel title="Próximas revisões" icon={UsersRound}>
          {revisions.length ? <ul className="p10-rows">{revisions.slice(0, 6).map((r) => <li key={r.id}><a href={minuteUrl(r.id)}>{r.data.title}<small>{dateLabel(r.data.nextReview)}</small></a></li>)}</ul>
            : <p className="operation-empty">Nenhuma revisão futura agendada.</p>}
        </P10Panel>
      </aside>
    </div>
    {creating && <NewMinute company={company} selectCompany={setCompany} account={account} data={data} close={() => setCreating(false)} />}
  </div>;
}

function NewMinute({ company, selectCompany, account, data, close }: {
  company: string; selectCompany: (company: string) => void; account?: Account; data: Portfolio; close: () => void;
}) {
  const [title, setTitle] = useState("");
  const [day, setDay] = useState(today());
  const [template, setTemplate] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [id] = useState(() => crypto.randomUUID());
  const [command] = useState(() => crypto.randomUUID());
  return <Dialog title="Nova ata" icon={FileText} close={close} busy={busy} drawer>
    <form className="p10-form" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true);
      try {
        await commitP10({ id, command, revision: 0, kind: "minute", company, data: { ...blankMinute,
          title, day, owner: data.me, objective: template === "revisao" ? "Revisar os indicadores do ciclo e acordar os próximos passos." : "" } });
        window.location.assign(minuteUrl(id));
      } catch (failure) { setError((failure as Error).message); } finally { setBusy(false); }
    }}>
      <div className="p10-fields">
        <label>Cliente<select value={company} required disabled={!!account} onChange={(e) => selectCompany(e.target.value)}>
          {data.accounts.map((a) => <option key={a.company} value={a.company}>{a.name}</option>)}</select></label>
        <label>Data da reunião<input type="date" required value={day} onChange={(e) => setDay(e.target.value)} /></label>
        <label className="p10-span">Título da ata<input required maxLength={240} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        <label className="p10-span">Modelo<select value={template} onChange={(e) => setTemplate(e.target.value)}><option value="">Reunião de alinhamento</option><option value="revisao">Revisão do ciclo PICO</option></select></label>
      </div>
      {error && <p className="crm-error" role="alert">{error}</p>}
      <footer className="p10-form-footer"><button type="button" className="crm-secondary" onClick={close}>Cancelar</button><button className="crm-primary" disabled={busy}>Abrir editor <ArrowRight size={16} /></button></footer>
    </form>
  </Dialog>;
}

function MinuteEditor({ record, account, data, p10, refresh, show }: {
  record: ClientRecord<"minute">; account: Account; data: Portfolio; p10: P10Data; refresh: () => void; show: (modal: Modal) => void;
}) {
  const company = account.company;
  const { value, setValue, save, status, error } = useDraft("minute", record.id, company, record.data, record.revision);
  const [issue, setIssue] = useState("");
  const [busy, setBusy] = useState(false);
  const [task, setTask] = useState<Commitment>();
  const [link, setLink] = useState("");
  const [comment, setComment] = useState("");
  const [feedback, setFeedback] = useState("");
  const profile = profileFor(data, company);
  const decisions = data.decisions.filter((d) => d.company === company);
  const links = p10.decisions.filter((d) => d.minute === record.id);
  const activeLinks = Array.from(new Map([...links].reverse().map((d) => [d.decision, d])).values());
  const plan = p10.records.plan.find((r) => r.id === value.plan);
  const assign = <K extends keyof Minute>(key: K, next: Minute[K]) => setValue((old) => ({ ...old, [key]: next }));
  async function persist(next: Minute) {
    if (busy) return;
    setBusy(true);
    try {
      await save(next, true);
      setIssue(""); refresh();
    } catch {}
    finally { setBusy(false); }
  }
  async function action(payload: Record<string, unknown>) {
    try {
      const latest = await save(value);
      const result = await commitP10({
        ...payload, command: crypto.randomUUID(), id: record.id, company, revision: latest?.revision || record.revision,
      });
      setIssue(""); return result;
    } catch (failure) {
      setIssue((failure as Error).message);
      throw failure;
    }
  }
  async function openDecision(modal: Modal) {
    if (busy) return;
    setBusy(true);
    try { await save(value); show(modal); }
    catch {} finally { setBusy(false); }
  }
  return <div className="p10-minute-editor">
    <AccentSurface tone="quiet" className="p10-panel p10-section-head">
      <div><a className="operation-action" href="/carteira?vista=atas">Atas e revisões</a><h1>Editor de ata de reunião</h1><p>{account.name} · {dateLabel(value.day)}</p></div>
      <div className="p10-actions"><span role="status">{status}</span>
        <button className="crm-secondary" type="button" disabled={busy} onClick={async () => {
          try { await navigator.clipboard.writeText(window.location.origin + minuteUrl(record.id)); setFeedback("Link copiado para compartilhar com a equipe."); }
          catch { setIssue("Não foi possível copiar o link."); }
        }}>Copiar link</button>
        {record.data.status !== "Rascunho" && <a className="crm-secondary" href={"/radar?"+new URLSearchParams({
          vista:"insights",ata:record.id,conta:record.company,versao:String(record.revision),
        })}>Guardar insight</a>}
        <button className="crm-primary" type="button" disabled={busy} onClick={() => void persist({ ...value, status: "Concluída" })}><Check size={17} /> {value.status === "Concluída" ? "Salvar alterações" : "Salvar e concluir"}</button>
      </div>
    </AccentSurface>
    {feedback && <p role="status">{feedback}</p>}
    {(error || issue) && <p className="crm-error" role="alert">{error || issue}</p>}
    <fieldset className="p10-minute-columns p10-minute-fields" disabled={busy}>
      <div className="p10-stack">
        <P10Panel title="Dados da reunião" icon={CalendarDays}><div className="p10-fields">
          <label className="p10-span">Título<input value={value.title} maxLength={240} onChange={(e) => assign("title", e.target.value)} /></label>
          <label>Data<input type="date" value={value.day} onChange={(e) => assign("day", e.target.value)} /></label>
          <Members data={data} value={value.owner} onChange={(v) => assign("owner", v)} />
          <label>Próxima revisão<input type="date" min={value.day} value={value.nextReview} onChange={(e) => assign("nextReview", e.target.value)} /></label>
          <label>Status<select value={value.status} onChange={(e) => assign("status", e.target.value as Minute["status"])}>
            {minuteStatuses.filter((s) => record.data.status === "Rascunho" || s !== "Rascunho").map((s) => <option key={s}>{s}</option>)}</select></label>
          <details className="p10-span"><summary>Participantes ({value.participants.length})</summary>
            {data.members.map((m) => <label className="p10-checkbox" key={m.id}>
              <input type="checkbox" checked={value.participants.includes(m.id)} onChange={(e) => assign("participants", e.target.checked ? [...value.participants, m.id] : value.participants.filter((p) => p !== m.id))} /> {m.name}
            </label>)}
          </details>
        </div></P10Panel>
        <P10Panel title="Objetivo da reunião" icon={Target}><textarea aria-label="Objetivo da reunião" rows={3} maxLength={6000} value={value.objective} onChange={(e) => assign("objective", e.target.value)} /></P10Panel>
        <P10Panel title="Contexto e evidências" icon={ClipboardList}><textarea aria-label="Contexto e evidências" rows={4} maxLength={6000} value={value.evidence} onChange={(e) => assign("evidence", e.target.value)} /></P10Panel>
        <P10Panel title="Principais pontos discutidos" icon={MessageSquare}><textarea aria-label="Principais pontos discutidos" rows={4} maxLength={6000} value={value.discussed} onChange={(e) => assign("discussed", e.target.value)} /></P10Panel>
        <P10Panel title="Decisões tomadas" icon={Gavel}><div className="p10-actions">
          <label>Vincular versão atual<select value={link} onChange={(e) => setLink(e.target.value)}><option value="">Selecione uma decisão</option>
            {decisions.map((d) => <option key={d.id} value={d.id}>{d.title || d.reason} · v{d.version}</option>)}</select></label>
          <button type="button" className="crm-secondary" disabled={busy || !link} onClick={async () => {
            const found = decisions.find((d) => d.id === link);
            if (!found) return;
            setBusy(true);
            try { await action({ kind: "link", decision: { id: found.id, version: found.version } }); setLink(""); refresh(); }
            catch {} finally { setBusy(false); }
          }}><Link2 size={16} /> Vincular</button>
          <button className="crm-secondary" type="button" disabled={!profile || busy} onClick={() => void openDecision({ kind: "decision", account, minute: record.id })}><Plus size={16} /> Registrar decisão</button>
        </div>
        {!profile && <p>Configure o perfil PICO para registrar decisões nesta conta.</p>}
        {activeLinks.length > 0 && <ul className="p10-rows">{activeLinks.map((d) => {
          const current = decisions.find((e) => e.id === d.decision);
          return <li key={d.decision}><div>
            <a href={p10Url(company, "plano") + "&versao=" + d.version + "#decisao-" + d.decision}>{d.title} <small>Versão {d.version}</small></a>
            {current?.status === "Aberta" && <button className="crm-secondary" type="button" disabled={busy}
              onClick={() => void openDecision({ kind: "review", decision: current, minute: record.id })}>Revisar decisão</button>}
          </div></li>;
        })}</ul>}
        </P10Panel>
        <P10Panel title="Próximos passos, responsáveis e prazos" icon={ListChecks}>
          <EditableActions data={data} actions={value.actions} owner={value.owner || data.me} onChange={(v) => assign("actions", v)}
            decisionOptions={activeLinks.map((d) => ({ id: d.decision, title: d.title }))} onTask={setTask} />
        </P10Panel>
        <P10Panel title="Revisões e comentários" icon={MessageSquare}>
          <form className="p10-actions" onSubmit={async (e) => {
            e.preventDefault(); setBusy(true);
            try { await action({ kind: "comment", text: comment }); setComment(""); refresh(); }
            catch {} finally { setBusy(false); }
          }}>
            <label>Comentário<input required maxLength={240} value={comment} onChange={(e) => setComment(e.target.value)} /></label>
            <button className="crm-secondary" disabled={busy}>Adicionar comentário</button>
          </form>
          <ul className="p10-rows">{[...value.comments].reverse().map((item, i) => <li key={item.at + i}>
            <span>{item.text}<small>{nameOf(data, item.author)} · {dateLabel(businessDay(new Date(item.at)))}</small></span></li>)}</ul>
          <details><summary>Histórico de salvamento</summary><ul className="p10-rows">{p10.revisions.map((v) => <li key={v.revision}>
            <span>Versão {v.revision} · {v.status}<small>{nameOf(data, v.author)} · {dateLabel(businessDay(new Date(v.at)))}</small></span>
          </li>)}</ul></details>
        </P10Panel>
      </div>
      <aside className="p10-stack">
        <P10Panel title="Contexto e vínculos" icon={Link2}>
          <p><a className="operation-action" href={p10Url(company, "geral")}>{account.name} <ArrowRight size={15} /></a></p>
          <Stages active={profile?.stage} />
          <p><a className="operation-action" href={p10Url(company, "jornada")}>Abrir jornada PICO <ArrowRight size={15} /></a></p>
        </P10Panel>
        <P10Panel title="Plano de crescimento" icon={Target}>
          <label>Plano vinculado<select value={value.plan} onChange={(e) => assign("plan", e.target.value)}><option value="">Selecione um plano</option>
            {p10.records.plan.filter((p) => p.company === company).map((p) => <option key={p.id} value={p.id}>{p.data.title}</option>)}
          </select></label>
          {plan && <p>{plan.data.objective} · {dateLabel(plan.data.due)}</p>}
          <a className="operation-action" href={p10Url(company, "crescimento")}>Abrir planos <ArrowRight size={15} /></a>
        </P10Panel>
        <P10Panel title="Próximos marcos" icon={CalendarDays}>
          {value.nextReview ? <p>Revisão em {dateLabel(value.nextReview)}</p> : <p className="operation-empty">Defina a próxima revisão nos dados da reunião.</p>}
          <ul className="p10-rows">{value.actions.filter((a) => a.due && !a.done).sort((a, b) => a.due.localeCompare(b.due)).slice(0, 4).map((a) =>
            <li key={a.id}><span>{a.title}<small>{dateLabel(a.due)}</small></span></li>)}</ul>
        </P10Panel>
        <button className="crm-secondary" type="button" disabled={busy} onClick={() => void persist(value)}>Salvar {value.status === "Rascunho" ? "rascunho" : "alterações"}</button>
      </aside>
    </fieldset>
    {task && <TaskDialog data={data} commitment={task} close={() => setTask(undefined)} confirm={async (payload) => {
      await action({ kind: "task", action: task.id, ...payload });
      setTask(undefined); refresh();
    }} />}
  </div>;
}

function TaskDialog({ data, commitment, close, confirm }: {
  data: Portfolio; commitment: Commitment; close: () => void; confirm: (payload: { title: string; owner: string; due: string }) => Promise<void>;
}) {
  const [title, setTitle] = useState(commitment.title);
  const [owner, setOwner] = useState(commitment.owner || data.me);
  const [due, setDue] = useState(commitment.due);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return <Dialog title="Criar tarefa na Execução" icon={ListChecks} close={close} busy={busy} drawer description="A tarefa ficará vinculada ao compromisso desta ata.">
    <form className="p10-form" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true);
      try { await confirm({ title, owner, due }); }
      catch (failure) { setError((failure as Error).message); }
      finally { setBusy(false); }
    }}>
      <label>Título<input required maxLength={240} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
      <Members data={data} value={owner} onChange={setOwner} required />
      <label>Prazo<input type="date" required value={due} onChange={(e) => setDue(e.target.value)} /></label>
      {error && <p className="crm-error" role="alert">{error}</p>}
      <footer className="p10-form-footer"><button type="button" className="crm-secondary" onClick={close} disabled={busy}>Cancelar</button><button className="crm-primary" disabled={busy}>Confirmar criação</button></footer>
    </form>
  </Dialog>;
}
