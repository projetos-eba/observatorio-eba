"use client";

import { ContextPanel } from "../projetos/context-panel";

import { AccentSurface } from "../workspace/accent-surface";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { dateLabel, money, today } from "../crm/model";
import { accessDenied, workspaceError, writeWorkspace, type WorkspaceRequestError } from "../workspace/http";
import { taskCapturedEvent } from "../workspace/capture";
import { useRecordOpened } from "../workspace/record-actions";
import { useWorkspaceQuery } from "../workspace/use-query";
import { WorkspaceShell } from "../workspace/shell";
import { taskKinds, taskStatuses, type Delivery, type Option, type Task } from "./model";
import "../crm/workspace.css";
import "../workspace/operation.css";
import "./workspace.css";

const hours = (minutes: number) => (minutes / 60).toLocaleString("pt-BR", { maximumFractionDigits: 2 }) + " h";
const minutes = (value: FormDataEntryValue | null) => value === "" || value === null ? null : Math.round(Number(value) * 60);
const decimal = (value: number | null) => value === null ? "" : value / 60;

function Options({ values, placeholder }: { values: Option[]; placeholder?: string }) {
  return <>{placeholder && <option value="">{placeholder}</option>}{values.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</>;
}

function TaskEditor({ task, data, submit, saving, close }: {
  task: Task; data: Delivery; submit: (event: FormEvent<HTMLFormElement>) => void; saving: boolean; close: () => void;
}) {
  const firstField = useRef<HTMLSelectElement>(null);
  useEffect(() => { firstField.current?.focus(); }, []);

  return <form className="delivery-form" onSubmit={submit} onKeyDown={(event) => {
    if (event.key === "Escape" && !event.defaultPrevented && !saving) close();
  }}>
    <label>Responsável<select ref={firstField} name="owner" defaultValue={task.owner} required><Options values={data.members} /></select></label>
    <label>Etapa<select name="status" defaultValue={task.status}>{taskStatuses.map((status) => <option key={status}>{status}</option>)}</select></label>
    <label>Prazo<input type="date" name="due" defaultValue={task.due} /></label>
    <label>Horas estimadas<input type="number" min={0} max={1666} step="any" name="estimate" defaultValue={decimal(task.estimate)} /></label>
    <label>Horas realizadas<input type="number" min={0} max={1666} step="any" name="actual" defaultValue={decimal(task.actual)} /></label>
    <label>Prioridade<select name="priority" defaultValue={task.priority || "Média"}><option>Baixa</option><option>Média</option><option>Alta</option></select></label>
    <label>Descrição<textarea name="description" maxLength={6000} defaultValue={task.description || ""}/></label>
    {!!task.checklist?.length && <fieldset><legend>Checklist</legend>{task.checklist.map(item=><label key={item.id}>
      <input type="checkbox" name={"todo-" + item.id} defaultChecked={item.done}/>{item.text}
    </label>)}</fieldset>}
    <button className="crm-primary" disabled={saving}>Salvar tarefa</button>
    <button type="button" className="crm-secondary" onClick={close}>Fechar</button>
  </form>;
}

export default function DeliveryPage() {
  const [month, setMonth] = useState(() => today().slice(0, 7));
  const [client, setClient] = useState(() => typeof window === "undefined" ? "" : new URLSearchParams(window.location.search).get("cliente") || "");
  const [overdue] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("vista")==="vencidas");
  const [directTask] = useState(() => typeof window === "undefined" ? "" : new URLSearchParams(window.location.search).get("tarefa") || "");
  const [page, setPage] = useState(1);
  const [selected, select] = useState("");
  const [saving, setSaving] = useState(false);
  const [writeError, setWriteError] = useState<WorkspaceRequestError>();
  const [notice, setNotice] = useState("");
  const pending = useRef<{ signature: string; id: string } | null>(null);
  const returnToTask = useRef("");
  const url = "/api/execucao?" + new URLSearchParams({ mes: month, pagina: String(page), ...(overdue ? { vista:"vencidas" } : {}), ...(directTask ? { tarefa: directTask } : client ? { cliente: client } : {}) });
  const query = useWorkspaceQuery<Delivery>(url, "Execução indisponível.");
  const error = writeError || query.error;
  const data = accessDenied(writeError) ? undefined : query.data;
  const openedTask = directTask && data?.tasks.some(task=>task.id===directTask);
  useRecordOpened(openedTask ? {kind:"task",scope:"",id:directTask} : undefined);
  useEffect(()=>{
    if (!openedTask) return;
    const target = document.getElementById("tarefa-"+directTask);
    target?.focus();
  },[openedTask,directTask]);
  const options = accessDenied(error) ? [] : query.previous?.accounts || [];
  const { loading, refresh } = query;
  useEffect(() => {
    // A task captured from this screen should appear without a reload.
    const onTaskCaptured = () => refresh();
    window.addEventListener(taskCapturedEvent, onTaskCaptured);
    return () => window.removeEventListener(taskCapturedEvent, onTaskCaptured);
  }, [refresh]);

  function closeEditor(id: string) {
    returnToTask.current = id;
    select("");
  }

  async function save(event: FormEvent<HTMLFormElement>, action: string, extra: Record<string, unknown> = {}) {
    event.preventDefault();
    if (saving || loading || data?.readOnly) return;
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    const command: Record<string, unknown> = { ...values, ...extra, action };
    for (const key of ["estimate", "actual", "minutes"]) if (key in values) command[key] = minutes(values[key]);
    for (const key of ["revenue", "costs", "hourly"]) if (key in values) command[key] = Math.round(Number(values[key]) * 100);
    if (action === "update") {
      const task = data?.tasks.find(item=>item.id===extra.id);
      command.details = { description:String(values.description ?? ""),priority:values.priority,
        checklist:task?.checklist?.map(item=>({...item,done:values["todo-" + item.id]!==undefined})) ?? [] };
    }
    if (action === "create") {
      const signature = JSON.stringify(command);
      if (pending.current?.signature !== signature) pending.current = { signature, id: crypto.randomUUID() };
      command.id = pending.current.id;
    }
    setSaving(true);
    setWriteError(undefined);
    setNotice("");
    try {
      await writeWorkspace("/api/execucao", command, "Não foi possível salvar a execução.");
      if (action === "create") { pending.current = null; form.reset(); }
      if (action === "update" && typeof extra.id === "string") closeEditor(extra.id);
      setNotice("Alteração salva.");
      refresh();
    } catch (problem) { setWriteError(workspaceError(problem, "Não foi possível salvar a execução.")); }
    finally { setSaving(false); }
  }
  const account = new Map(data?.accounts.map((item) => [item.id, item.name]));
  const member = new Map(data?.members.map((item) => [item.id, item.name]));
  const finance = data?.finance.find((item) => item.company === client);
  const availability = data?.capacity.find((item) => item.owner === data.me)?.available ?? null;
  return <WorkspaceShell current="/execucao" title="Execução">
    <header className="delivery-heading"><h1>Execução</h1><p>Produção, capacidade da equipe e margem dos clientes.</p></header>
    {(directTask||overdue) && <a className="crm-secondary" href="/execucao">Ver todas as tarefas</a>}
    {error && <p className="crm-error" role="alert">{error.message} {error.status === 401 ?
      <a href="/signin-with-chatgpt?return_to=%2Fexecucao">Entrar</a> :
      <button type="button" onClick={() => { setWriteError(undefined); if (accessDenied(writeError)) query.reset(); else refresh(); }}>Recarregar</button>}</p>}
    {notice && <p role="status">{notice}</p>}
    {loading && <p role="status">Carregando execução…</p>}
    {(options.length > 0 || !accessDenied(error)) && <div className="delivery-form">
        <label>Cliente<select value={client} onChange={(event) => { setClient(event.target.value); setPage(1); select(""); setWriteError(undefined); }}><Options values={options} placeholder="Todos os clientes" /></select></label>
        <label>Mês financeiro<input type="month" value={month} onChange={(event) => { if (event.target.value) { setMonth(event.target.value); setPage(1); select(""); setWriteError(undefined); } }} /></label>
      </div>}
    {data && <>
      {data.readOnly ? <p role="status">Cliente na Lixeira · execução em modo de leitura.</p> : data.accounts.length ? <details className="delivery-panel" open={!data.total || undefined}>
        <summary>Criar tarefa de produção</summary>
        <form className="delivery-form" onSubmit={(event) => void save(event, "create")}>
          <label>Tarefa<input name="title" required maxLength={240} /></label>
          <label>Cliente<select name="company" key={client} defaultValue={client} required><Options values={data.accounts} placeholder="Selecione" /></select></label>
          <label>Responsável<select name="owner" required><Options values={data.members} placeholder="Selecione" /></select></label>
          <label>Tipo<select name="kind">{taskKinds.map((kind) => <option key={kind}>{kind}</option>)}</select></label>
          <label>Prazo<input name="due" type="date" defaultValue={data.today} required /></label>
          <label>Horas estimadas<input name="estimate" type="number" min={0} max={1666} step="any" /></label>
          <button className="crm-primary" disabled={saving || loading}>Criar tarefa</button>
        </form>
      </details> : <p className="operation-empty">Registre uma venda ganha para iniciar a produção. <a href="/crm?vista=funil">Abrir funil</a></p>}
      <AccentSurface tone="quiet" aria-label="Kanban de produção" className="delivery-kanban" tabIndex={0}>
        {taskStatuses.map((status) => <section className="delivery-panel" key={status}><h2>{status}</h2>
          {data.tasks.filter((task) => task.status === status).map((task) => <article key={task.id} id={`tarefa-${task.id}`} tabIndex={directTask===task.id ? -1 : undefined} className="delivery-card">
            <h3>{task.title}</h3><p>{task.projectTitle || account.get(task.company)} · {task.kind}{task.priority && " · " + task.priority}</p>
            <p>{member.get(task.owner)} · {dateLabel(task.due)}{task.estimate !== null && " · " + hours(task.estimate)}</p>
            {task.project && <a href={"/projetos?" + new URLSearchParams({id:task.project})}>Abrir projeto</a>}
            {task.minute && <a href={"/carteira?" + new URLSearchParams({ vista: "atas", ata: task.minute })}>Abrir ata</a>}
            {task.decision && <a href={"/carteira?" + new URLSearchParams({ vista: "contas", conta: task.company, aba: "plano" }) + "#decisao-" + task.decision}>Abrir decisão</a>}
            {task.deal && <a href={"/crm?" + new URLSearchParams({ ficha: task.deal, vista: "contas" })}>Ver passagem</a>}
            {!data.readOnly && (selected === task.id ? <TaskEditor key={task.revision} task={task} data={data} saving={saving || loading} close={() => closeEditor(task.id)}
              submit={(event) => void save(event, "update", { id: task.id, revision: task.revision })} /> :
              <button className="crm-secondary" type="button" onClick={() => {
                returnToTask.current = "";
                select(task.id);
              }} ref={(button) => {
                if (!button || loading || returnToTask.current !== task.id) return;
                returnToTask.current = "";
                button.focus();
              }}>Editar ou mover</button>)}
            {directTask===task.id && !data.readOnly && <ContextPanel record={{kind:"task",id:task.id,scope:""}}/>}
          </article>)}
          {!data.tasks.some((task) => task.status === status) && <p className="operation-empty">Sem tarefas nesta etapa.</p>}
        </section>)}
      </AccentSurface>
      {data.total > 48 && <div className="delivery-form">
        <button className="crm-secondary" disabled={loading || page <= 1} onClick={() => { setPage(page - 1); select(""); setWriteError(undefined); }}>Anterior</button>
        <span>Página {page} de {Math.ceil(data.total / 48)}</span>
        <button className="crm-secondary" disabled={loading || page * 48 >= data.total} onClick={() => { setPage(page + 1); select(""); setWriteError(undefined); }}>Próxima</button>
      </div>}
      {!data.readOnly && <section className="delivery-panel"><h2 id="delivery-capacity-title">Capacidade da semana de {dateLabel(data.week)}</h2>
        <p>Tarefas abertas com prazo até o fim desta semana, incluindo atrasos.</p>
        <form className="delivery-form" onSubmit={(event) => void save(event, "capacity", { week: data.week })}>
          <label>Minhas horas disponíveis na semana<input type="number" name="minutes" min={0} max={168} step="any" key={availability} defaultValue={decimal(availability)} required /></label>
          <button className="crm-secondary" disabled={saving || loading}>Salvar disponibilidade</button>
        </form>
        <div className="delivery-table" role="region" aria-labelledby="delivery-capacity-title" tabIndex={0}><table className="operation-queue"><thead><tr>{["Responsável", "Tarefas", "Estimativa", "Disponível", "Gargalos"].map((title) => <th scope="col" key={title}>{title}</th>)}</tr></thead>
          <tbody>{data.capacity.map((row) => <tr key={row.owner}><th scope="row">{member.get(row.owner)}</th><td>{row.pending}</td>
            <td>{hours(row.estimated)}{row.unestimated > 0 && " · " + row.unestimated + " sem estimativa"}</td><td>{row.available === null ? "A definir" : hours(row.available)}</td>
            <td>{[row.blocked > 0 && row.blocked + " bloqueadas", row.overdue > 0 && row.overdue + " atrasadas",
              row.available !== null && row.estimated > row.available && hours(row.estimated - row.available) + " acima da capacidade"].filter(Boolean).join(" · ") || "—"}</td></tr>)}</tbody></table></div>
      </section>}
      <section className="delivery-panel"><h2 id="delivery-finance-title">Rentabilidade · {data.month}</h2>
        <p>Receita realizada menos custos diretos e horas das tarefas concluídas, ao custo-hora informado.</p>
        <div className="delivery-table" role="region" aria-labelledby="delivery-finance-title" tabIndex={0}><table className="operation-queue"><thead><tr>{["Cliente", "Mensalidade contratada", "Receita realizada", "Custos totais", "Horas", "Margem"].map((title) => <th scope="col" key={title}>{title}</th>)}</tr></thead>
          <tbody>{data.finance.filter((item) => !client || item.company === client).map((item) => {
            const total = item.costs !== null && item.hourly !== null && !item.missing ? item.costs + Math.round(item.actual * item.hourly / 60) : null;
            const margin = item.revenue !== null && total !== null ? item.revenue - total : null;
            return <tr key={item.company}><th scope="row">{account.get(item.company)}</th><td>{money(item.recurring)}</td><td>{money(item.revenue)}</td>
              <td>{money(total)}</td><td>{hours(item.actual)}{item.missing > 0 && " · " + item.missing + " tarefas sem horas"}</td>
              <td>{money(margin)}{margin !== null && !!item.revenue && " · " + (margin / item.revenue * 100).toFixed(1) + "%"}</td></tr>;
          })}</tbody></table></div>
        {data.admin && (finance ? <form className="delivery-form" key={[finance.company, data.month, finance.revision].join(":")} onSubmit={(event) => void save(event, "finance", { company: finance.company, month: data.month, revision: finance.revision })}>
          {([["revenue", "Receita realizada (R$)"], ["costs", "Custos diretos (R$)"], ["hourly", "Custo por hora (R$)"]] as const).map(([key, label]) =>
            <label key={key}>{label}<input name={key} type="number" min={0} max={99999999.99} step={0.01} defaultValue={finance[key] === null ? "" : finance[key] / 100} required /></label>)}
          <button disabled={saving || loading} className="crm-primary">Salvar valores</button>
        </form> : <p>Selecione um cliente para registrar os valores do mês.</p>)}
      </section>
    </>}
  </WorkspaceShell>;
}
