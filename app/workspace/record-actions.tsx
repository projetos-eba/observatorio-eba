"use client";

import { useEffect, useState } from "react";
import { Link2, Star } from "lucide-react";
import { requestWorkspace, workspaceError, writeWorkspace } from "./http";
import type { RecordRef, WorkspaceRecord } from "./records";

const path = "/api/atalhos";
const changed = "eba:record-favorite";
const failure = "Não foi possível salvar o favorito.";

export function useRecordOpened(item?: RecordRef) {
  const kind = item?.kind, id = item?.id, scope = item?.scope;
  useEffect(() => {
    if (kind && id && scope !== undefined) {
      void writeWorkspace(path,{action:"open",kind,id,scope},"Registro indisponível.").catch(()=>{});
    }
  },[kind,id,scope]);
}

export function RecordActions({ item, href, favorite: initial }: { item: RecordRef; href: string; favorite?: boolean }) {
  const { kind, id, scope } = item;
  const [favorite,setFavorite] = useState(initial);
  const [busy,setBusy] = useState(false);
  const [notice,setNotice] = useState("");
  const [error,setError] = useState("");
  useEffect(()=>{
    const abort = new AbortController();
    if (initial === undefined) {
      void requestWorkspace<WorkspaceRecord>(path+"?"+new URLSearchParams({kind,id,scope}),failure,{signal:abort.signal})
        .then(record=>{if(!abort.signal.aborted)setFavorite(record.favorite);}).catch(()=>{});
    }
    return ()=>abort.abort();
  },[kind,id,scope,initial]);
  async function toggle() {
    if (busy || favorite === undefined) return;
    const next = !favorite;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await writeWorkspace(path,{action:"favorite",kind,id,scope,favorite:next},failure);
      setFavorite(next);
      setNotice(next ? "Adicionado aos favoritos." : "Retirado dos favoritos.");
      window.dispatchEvent(new Event(changed));
    } catch (problem) {
      setError(workspaceError(problem,failure).message);
    } finally {
      setBusy(false);
    }
  }
  async function copy() {
    setError("");
    setNotice("");
    try {
      await navigator.clipboard.writeText(new URL(href,window.location.origin).href);
      setNotice("Link copiado.");
    } catch {
      setError("Não foi possível copiar. Abra o registro para copiar o endereço.");
    }
  }
  return <div className="workspace-record-actions">
    <button type="button" className="crm-secondary" disabled={busy||favorite===undefined} aria-pressed={!!favorite} onClick={()=>void toggle()}>
      <Star size={16} fill={favorite ? "currentColor" : "none"} aria-hidden="true"/> Favorito
    </button>
    <button type="button" className="crm-secondary" onClick={()=>void copy()}><Link2 size={16} aria-hidden="true"/> Copiar link</button>
    {notice && <span role="status">{notice}</span>}
    {error && <span role="alert">{error}</span>}
  </div>;
}
export const recordFavoriteChanged = changed;
