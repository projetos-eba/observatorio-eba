"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { WorkspaceShell } from "../workspace/shell";
import { useWorkspaceQuery } from "../workspace/use-query";
import { workspaceError, writeWorkspace } from "../workspace/http";
import { canPurgeKind, personalTrash, trashItemHref, trashKinds, trashLabels, type TrashEntry, type TrashPreview } from "./model";
import "../crm/workspace.css";
import "../workspace/operation.css";
import "../execucao/workspace.css";
import "./workspace.css";

type ArchiveEntry = TrashEntry | (Omit<TrashEntry,"kind"> & {kind:"project";manageable:boolean});
type Listing = { entries: ArchiveEntry[]; brands: { id: string; name: string }[]; next: boolean; enabled: boolean; admin: boolean };
const timestamp = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });

const subscribeToLocation = (read:()=>void) => {
  window.addEventListener("popstate",read);
  return ()=>window.removeEventListener("popstate",read);
};

export default function TrashPage() {
  const initialView=useSyncExternalStore(subscribeToLocation,
    ()=>new URLSearchParams(window.location.search).get("vista")==="arquivados" ? "arquivados" : "lixeira",()=>"lixeira");
  const [selectedView,setView] = useState<string>();
  const view=selectedView ?? initialView;
  const [term,setTerm] = useState("");
  const [kind, setKind] = useState("");
  const [brand, setBrand] = useState("");
  const [page, setPage] = useState(1);
  const [selected,setSelected] = useState<TrashEntry|null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const retry = useRef<{ key: string; command: string } | undefined>(undefined);
  const query = useWorkspaceQuery<Listing>("/api/lixeira?" + new URLSearchParams({ tipo: kind, marca: brand, pagina: String(page), vista:view, q:term }), "Não foi possível carregar a Lixeira.");

  const confirm = useWorkspaceQuery<TrashPreview>(selected ? "/api/lixeira?" + new URLSearchParams({
    tipo:selected.kind,marca:selected.scope,id:selected.target,
  }) : "", "Não foi possível conferir a exclusão.");

  function closeConfirmation() {
    dialog.current?.close();
    setSelected(null);
  }

  async function apply(entry: ArchiveEntry, action: "restore" | "purge" | "resume") {
    if (busy) return;
    setBusy(entry.command);
    setError("");
    setNotice("");
    const attemptKey = action + ":" + entry.command;
    if (retry.current?.key !== attemptKey) retry.current = { key: attemptKey, command: crypto.randomUUID() };
    try {
      if (entry.kind==="project") {
        await writeWorkspace("/api/projetos",{action:"status",status:"Restaurar",id:entry.target,revision:entry.revision,command:retry.current.command},
          "Não foi possível restaurar o projeto.");
        setNotice("Projeto restaurado.");
        query.refresh();
        return;
      }
      const result = await writeWorkspace<{pending?:boolean;files?:number;bytes?:number}>("/api/lixeira", {
        command: retry.current.command, action, kind: entry.kind, scope: entry.scope,
        target: entry.target, revision: entry.revision, entityVersion: entry.entityVersion,
      }, "Não foi possível concluir a ação na Lixeira.");
      retry.current = undefined;
      closeConfirmation();
      setNotice(action === "restore" ? entry.title + " foi restaurado." : result.pending
        ? "A limpeza dos arquivos está pendente. Use Retomar limpeza para tentar novamente."
        : `Item excluído definitivamente. ${result.files ?? 0} arquivo(s) removido(s).`);
      if (!result.pending && page > 1 && query.data?.entries.length === 1) setPage(page - 1);
      else query.refresh();
    } catch (problem) {
      const failure = workspaceError(problem, "Não foi possível concluir a ação na Lixeira.");
      setError(failure.message);
      if (failure.status === 409) {
        retry.current = undefined;
        query.refresh();
        confirm.refresh();
      }
    } finally {
      setBusy("");
    }
  }

  return <WorkspaceShell current="/lixeira" title="Lixeira" canTrash={!!query.data}>
    <header className="delivery-heading"><h1>Lixeira</h1><p>Restaure itens ou exclua definitivamente anotações, capturas e materiais da Biblioteca.</p></header>
    {query.error && <p role="alert">{query.error.message}</p>}
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {query.loading && <p role="status">Carregando a Lixeira…</p>}
    {query.data && <>
      <div className="trash-actions" role="group" aria-label="Visualização da Lixeira">
        {(["lixeira","arquivados"] as const).map(option=><button type="button" className="crm-secondary" key={option}
          aria-pressed={view===option} onClick={()=>{setView(option);setPage(1);if(option==="lixeira" && kind==="project")setKind("");setNotice("");setError("");}}>
          {option==="lixeira" ? "Lixeira" : "Arquivados"}
        </button>)}
      </div>
      <div className="delivery-form">
        <label>Buscar pelo título<input type="search" maxLength={100} value={term} onChange={event=>{setTerm(event.target.value);setPage(1);}}/></label>
        <label>Tipo<select value={kind} onChange={event => { setKind(event.target.value); setPage(1); }}>
          <option value="">Todos os tipos</option>
          {view==="arquivados" && <option value="project">Projeto</option>}
          {trashKinds.filter(key=>query.data?.admin || personalTrash(key)).map(key => <option key={key} value={key}>{trashLabels[key]}</option>)}
        </select></label>
        <label>Marca<select value={brand} onChange={event => { setBrand(event.target.value); setPage(1); }}>
          <option value="">Todas as marcas</option>
          {brand && !query.data.brands.some(option => option.id === brand) && <option value={brand}>{brand}</option>}
          {query.data.brands.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
        </select></label>
      </div>
      {!query.data.enabled && <p role="status">As alterações na Lixeira estão temporariamente pausadas.</p>}
      {!query.data.entries.length && <p>Nenhum item encontrado para estes filtros.</p>}
      <ul className="trash-entries">
        {query.data.entries.map(entry => <li className="trash-entry" key={entry.command}>
          <div>
            {entry.kind==="project" ? <a className="link-action" href={"/projetos?"+new URLSearchParams({id:entry.target})}>{entry.title}</a> : personalTrash(entry.kind) || entry.purgePending ? <strong>{entry.title}</strong> : <a className="link-action" href={trashItemHref(entry)}>{entry.title}</a>}
            <small>{entry.kind==="project" ? "Projeto" : trashLabels[entry.kind]} · {entry.brandName}</small>
            <small>{timestamp.format(new Date(entry.at))} · {entry.author}</small>
            {entry.parentArchived && <small>Restaure primeiro o cliente desta marca.</small>}
          </div>
          <div className="trash-actions">
            {entry.purgePending ? <button type="button" className="crm-secondary" disabled={!!busy||!query.data?.enabled}
              onClick={()=>void apply(entry,"resume")}>Retomar limpeza</button> : <>
              <button type="button" className="crm-secondary" aria-label={"Restaurar " + entry.title}
                disabled={!!busy || entry.parentArchived || (entry.kind==="project" ? !entry.manageable : !query.data?.enabled)} onClick={() => void apply(entry,"restore")}>Restaurar</button>
              {view==="lixeira"&&entry.kind!=="project"&&canPurgeKind(entry.kind)&&<button type="button" className="crm-secondary" disabled={!!busy||entry.parentArchived||!query.data?.enabled} onClick={()=>{
                setError("");confirm.reset();setSelected(entry);dialog.current?.showModal();
              }}>Excluir definitivamente</button>}
            </>}
          </div>
        </li>)}
      </ul>
      {(page > 1 || query.data.next) && <nav className="trash-actions" aria-label="Páginas da Lixeira">
        <button type="button" className="crm-secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>Anterior</button>
        <span>Página {page}</span>
        <button type="button" className="crm-secondary" disabled={!query.data.next} onClick={() => setPage(page + 1)}>Próxima</button>
      </nav>}
    </>}
    <dialog ref={dialog} className="trash-dialog" aria-labelledby="purge-title"
      onCancel={event=>{event.preventDefault();if(!busy)closeConfirmation();}}>
      <h2 id="purge-title">Excluir definitivamente?</h2>
      <p><strong>{selected?.title}</strong></p>
      <p>Esta ação é irreversível. Os arquivos usados por outros registros serão preservados.</p>
      {confirm.loading&&<p role="status">Conferindo arquivos e vínculos…</p>}
      {confirm.data&&<p>{confirm.data.files ?? 0} arquivo(s) elegível(is) para remoção, {((confirm.data.bytes ?? 0)/1024/1024).toLocaleString("pt-BR",{maximumFractionDigits:2})} MB.</p>}
      {(confirm.data?.blocked||confirm.error||error)&&<p role="alert">{confirm.data?.blocked||confirm.error?.message||error}</p>}
      <div className="trash-actions">
        <button type="button" autoFocus className="crm-secondary" disabled={!!busy} onClick={closeConfirmation}>Cancelar</button>
        <button type="button" className="crm-secondary" disabled={!!busy||confirm.loading||!!confirm.error||!confirm.data?.archived||!!confirm.data.blocked}
          onClick={()=>{if(selected&&confirm.data)void apply({...selected,revision:confirm.data.revision,entityVersion:confirm.data.entityVersion},"purge");}}>Confirmar exclusão definitiva</button>
      </div>
    </dialog>
  </WorkspaceShell>;
}
