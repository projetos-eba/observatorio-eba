"use client";

import { ContextPanel } from "../projetos/context-panel";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { DeleteButton } from "@/components/ui/delete-button";
import { dateLabel, normalize } from "../crm/model";
import { accessDenied, workspaceError, writeWorkspace, type WorkspaceRequestError } from "../workspace/http";
import { useWorkspaceQuery } from "../workspace/use-query";
import { WorkspaceShell } from "../workspace/shell";
import { statuses, type DecisionPage, type Experiment, type ExperimentData } from "./model";
import "../crm/workspace.css";
import "../workspace/operation.css";
import "../execucao/workspace.css";

function ExperimentForm({ item, data, busy, save }: {
  item?: Experiment; data: ExperimentData; busy: boolean; save: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return <form className="delivery-form" onSubmit={save}>
    <label>Título<input name="title" defaultValue={item?.title} maxLength={240} required /></label>
    <label>Hipótese<textarea name="hypothesis" defaultValue={item?.hypothesis} maxLength={12000} required /></label>
    <label>Indicador<input name="metric" defaultValue={item?.metric} maxLength={500} required /></label>
    <label>Análise do Radar<select name="recordId" defaultValue={item?.recordId || ""}>
      <option value="">Sem vínculo</option>{data.signals.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
    </select></label>
    <label>Status<select name="status" defaultValue={item?.status}>{statuses.map((status) => <option key={status}>{status}</option>)}</select></label>
    <label>Início<input type="date" name="startDate" defaultValue={item?.startDate} /></label>
    <label>Fim<input type="date" name="endDate" defaultValue={item?.endDate} /></label>
    <label>Resultado<textarea name="result" defaultValue={item?.result} maxLength={12000} /></label>
    <label>Aprendizado reutilizável<textarea name="learning" defaultValue={item?.learning} maxLength={12000} /></label>
    <button className="crm-primary" disabled={busy}>{item ? "Salvar experimento" : "Cadastrar experimento"}</button>
  </form>;
}

function DecisionPicker({ linked, disabled, save }: {
  linked: ReadonlySet<string>; disabled: boolean; save: (decision: string) => Promise<boolean>;
}) {
  const [term, setTerm] = useState("");
  const [filter, setFilter] = useState("");
  const [page, setPage] = useState(1);
  const [selected, select] = useState("");
  const query = useWorkspaceQuery<DecisionPage>("/api/experimentos?" + new URLSearchParams({
    vista: "decisoes", q: filter, pagina: String(page),
  }), "Não foi possível buscar decisões.");
  const options = query.data?.rows.filter((row) => !linked.has(row.id)) || [];
  return <div>
    <form className="delivery-form" onSubmit={(event) => { event.preventDefault(); select(""); setFilter(term.trim()); setPage(1); }}>
      <label>Buscar decisão ou cliente<input type="search" maxLength={120} value={term} onChange={(event) => setTerm(event.target.value)} /></label>
      <button className="crm-secondary" type="submit">Buscar decisões</button>
    </form>
    {query.loading && <p role="status">Buscando decisões…</p>}
    {query.error && <p role="alert">{query.error.message} <button type="button" onClick={query.refresh}>Tentar novamente</button></p>}
    {query.data && <>
      {options.length ? <form className="delivery-form" onSubmit={async (event) => {
        event.preventDefault();
        if (selected && await save(selected)) select("");
      }}>
        <label>Decisão<select required value={selected} onChange={(event) => select(event.target.value)}><option value="">Selecione</option>
          {options.map((option) => <option key={option.id} value={option.id}>{option.client} · {option.title}</option>)}
        </select></label>
        <button className="crm-secondary" disabled={disabled || !selected}>Vincular</button>
      </form> : <p>Sem decisões disponíveis nesta página.</p>}
      {(page > 1 || query.data.next) && <div className="delivery-form">
        <button type="button" className="crm-secondary" disabled={page === 1} onClick={() => { select(""); setPage(page - 1); }}>Anterior</button>
        <span>Página {page}</span>
        <button type="button" className="crm-secondary" disabled={!query.data.next} onClick={() => { select(""); setPage(page + 1); }}>Próxima</button>
      </div>}
    </>}
  </div>;
}

export default function Experiments() {
  const [search, setSearch] = useState("");
  const [writeError, setWriteError] = useState<WorkspaceRequestError>();
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [linking, setLinking] = useState("");
  const pending = useRef<{ signature: string; id: string } | null>(null);
  const query = useWorkspaceQuery<ExperimentData>("/api/experimentos", "Experimentos indisponíveis.");
  const error = writeError || query.error;
  const data = accessDenied(writeError) ? undefined : query.data;
  const { loading, refresh } = query;

  async function send(path: string, method: string, body: Record<string, unknown>) {
    if (busy || loading) return false;
    setBusy(true); setWriteError(undefined); setNotice("");
    try {
      await writeWorkspace(path, body, "Não foi possível salvar o experimento.", method);
      setNotice("Alteração salva.");
      refresh();
      return true;
    } catch (problem) {
      setWriteError(workspaceError(problem, "Não foi possível salvar o experimento."));
      return false;
    } finally { setBusy(false); }
  }
  async function save(event: FormEvent<HTMLFormElement>, item?: Experiment) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    if (values.status === "Concluído" && !String(values.result).trim()) {
      setWriteError(workspaceError(null, "Registre o resultado antes de concluir o experimento."));
      return;
    }
    const signature = JSON.stringify(values);
    if (!item && pending.current?.signature !== signature) pending.current = { signature, id: crypto.randomUUID() };
    const id = item?.id || pending.current!.id;
    if (await send("/api/store", "PUT", { collection: "tests", id, revision: item?.revision || 0, data: { ...values, id } })) {
      if (!item) { form.reset(); pending.current = null; }
      form.closest("details")?.removeAttribute("open");
    }
  }
  useEffect(()=>{
    if (!data || !window.location.hash.startsWith("#experimento-")) return;
    document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
  },[data]);
  const term = normalize(search);
  const visible = data?.tests.filter((item) => normalize([item.title, item.hypothesis, item.metric, item.result, item.learning].join(" ")).includes(term)) || [];
  return <WorkspaceShell current="/experimentos" title="Memória de experimentos">
    <header className="delivery-heading"><h1>Memória de experimentos</h1><p>Recupere hipóteses, resultados e decisões para orientar o próximo teste.</p></header>
    {error && <p className="crm-error" role="alert">{error.message} {error.status === 401 ? <a href="/signin-with-chatgpt?return_to=%2Fexperimentos">Entrar</a> :
      <button type="button" onClick={() => { setWriteError(undefined); if (accessDenied(writeError)) query.reset(); else refresh(); }}>Recarregar</button>}</p>}
    {notice && <p role="status">{notice}</p>}
    {loading && <p role="status">Carregando experimentos…</p>}
    {data && <>
      <details className="delivery-panel" open={data.tests.length === 0 || undefined}><summary>Novo experimento</summary>
        <ExperimentForm data={data} busy={busy || loading} save={(event) => void save(event)} />
      </details>
      <div className="delivery-form"><label>Buscar experimentos<input type="search" value={search} onChange={(event) => setSearch(event.target.value)} /></label></div>
      {!visible.length && <p className="operation-empty">{search ? "Nenhum experimento com esse termo." : "Cadastre a primeira hipótese acima."}</p>}
      {visible.map((item) => {
        const linked = data.links.filter((link) => link.experiment === item.id);
        return <article className="delivery-panel" key={item.id} id={"experimento-" + item.id}>
          <h2>{item.title}</h2><p>{item.status} · {item.metric}{item.startDate && " · " + dateLabel(item.startDate)}{item.endDate && " a " + dateLabel(item.endDate)}</p>
          <p><b>Hipótese</b> · {item.hypothesis}</p>
          {item.result && <p><b>Resultado</b> · {item.result}</p>}
          {item.learning && <p><b>Aprendizado</b> · {item.learning}</p>}
          {item.recordId && <p><a href={"/radar?" + new URLSearchParams({ analise: item.recordId }) + "#radar"}>Ver análise do Radar</a></p>}
          {linked.length > 0 && <ul>{linked.map((link) => <li key={link.id}>
            <div className="delivery-linked-decision">
              <a href={"/carteira?" + new URLSearchParams({ vista: "contas", conta: link.company }) + "#decisao-" + link.id}>{link.client} · {link.title}</a>
              {link.archived ? <small>Cliente na Lixeira</small> : <DeleteButton label={"Retirar vínculo com " + link.title} disabled={busy || loading}
                onClick={() => void send("/api/experimentos", "POST", { experiment: item.id, decision: link.id, linked: false })} />}
            </div>
          </li>)}</ul>}
          <details><summary>Editar experimento</summary>
            <ExperimentForm key={item.revision} item={item} data={data} busy={busy || loading} save={(event) => void save(event, item)} />
          </details>
          <button type="button" className="crm-secondary" aria-expanded={linking === item.id}
            aria-controls={`vincular-${item.id}`} onClick={() => setLinking(linking === item.id ? "" : item.id)}>Vincular decisão do cliente</button>
          {linking === item.id && <div id={`vincular-${item.id}`}>
            <DecisionPicker linked={new Set(linked.map(({ id }) => id))} disabled={busy || loading}
              save={(decision) => send("/api/experimentos", "POST", { experiment: item.id, decision, linked: true })} />
          </div>}
          <ContextPanel record={{kind:"experiment",id:item.id,scope:""}}/>
        </article>;
      })}
    </>}
  </WorkspaceShell>;
}
