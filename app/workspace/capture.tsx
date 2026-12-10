"use client";

import { useEffect, useState, type FormEvent } from "react";
import { CalendarDays, ClipboardList, Globe, Inbox, Megaphone, Plus, Rocket, Zap } from "lucide-react";
import { taskKinds, type Delivery } from "../execucao/model";
import { FormHeading, FormMessage, SelectionCards, useWorkspaceDialog } from "./form-patterns";
import { readFormDraft, storeFormDraft } from "./drafts";
import { accessDenied, workspaceError, writeWorkspace } from "./http";
import { useWorkspaceQuery } from "./use-query";
import { UniversalCapture, shortcutEnabled } from "../meu-espaco/universal-capture";
import { captureHref, type SpaceOptions } from "../meu-espaco/model";
import { requestWorkspace } from "./http";
import { optionsApi } from "../meu-espaco/client";

const captureEvent = "eba:capture";
export const captureSavedEvent = "eba:capture-saved";
export const taskCapturedEvent = "eba:task-captured";
const loadError = "Não foi possível carregar os clientes.";
const saveError = "Não foi possível salvar a tarefa. Tente novamente.";
const icons = [Globe, Megaphone, ClipboardList, Rocket];
const kinds = taskKinds.map((value, index) => ({ value, label: value, icon: icons[index] }));

export function CaptureButton({ className = "", label = "Capturar", task = false }: { className?: string; label?: string; task?: boolean }) {
  return <button type="button" className={`hub-capture-button ${className}`} onClick={() => window.dispatchEvent(new CustomEvent(captureEvent, { detail: task ? "task" : "universal" }))} aria-haspopup="dialog" aria-keyshortcuts={task ? undefined : "Control+Shift+Enter Meta+Shift+Enter"}>
    <Plus size={19} aria-hidden="true" /><span>{label}</span>
  </button>;
}

export function WorkspaceCapture() {
  const [open, setOpen] = useState<"task" | "universal" | null>(null);
  const [captureId, setCaptureId] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    const show = (event?: Event) => {
      if (!document.querySelector("dialog[open]")) {
        setOpen(event instanceof CustomEvent && event.detail === "task" ? "task" : "universal");
        setNotice("");
      }
    };
    const shortcut = (event: KeyboardEvent) => {
      if (!event.defaultPrevented && !event.altKey && (event.metaKey || event.ctrlKey) && event.shiftKey && event.key === "Enter" && !event.repeat && !event.isComposing && !document.querySelector("dialog[open]")) {
        event.preventDefault();
        void requestWorkspace<SpaceOptions>(optionsApi,"Captura indisponível.")
          .then(data=>{if(shortcutEnabled(data.me))show();})
          .catch(()=>show());
      }
    };
    window.addEventListener(captureEvent, show);
    window.addEventListener("keydown", shortcut);
    return () => {
      window.removeEventListener(captureEvent, show);
      window.removeEventListener("keydown", shortcut);
    };
  }, []);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 7000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  return <>
    {open === "task" && <CaptureDialog close={() => setOpen(null)} saved={() => { setOpen(null); setCaptureId(""); setNotice("Tarefa salva em Execução."); window.dispatchEvent(new Event(taskCapturedEvent)); }} />}
    {open === "universal" && <UniversalCapture close={()=>setOpen(null)} saved={id=>{setCaptureId(id);setOpen(null);setNotice("Captura guardada.");window.dispatchEvent(new Event(captureSavedEvent));}} />}
    <div role="status" className={notice ? "hub-toast" : "sr-only"}>{notice}{notice && <a href={captureId ? captureHref(captureId) : "/execucao"}>{captureId ? "Abrir captura" : "Abrir Execução"}</a>}</div>
  </>;
}

function CaptureDialog({ close, saved }: { close: () => void; saved: () => void }) {
  const panel = useWorkspaceDialog("#hub-capture-title");
  const { data, error, loading, refresh } = useWorkspaceQuery<Delivery>("/api/execucao", loadError);
  const [busy, setBusy] = useState(false);
  const returnTo = typeof window === "undefined" ? "/" : location.pathname + location.search;
  return <dialog ref={panel} className="hub-dialog hub-capture" aria-labelledby="hub-capture-title" onCancel={(event) => {
    event.preventDefault();
    if (!busy) close();
  }}>
    <FormHeading id="hub-capture-title" icon={Zap} title="Captura rápida" description="Crie uma tarefa para um cliente sem sair da página." close={close} busy={busy} />
    <div className="hub-capture-body">
      {loading && <p role="status">Carregando clientes disponíveis…</p>}
      {error && <><FormMessage>{error.message}</FormMessage>{accessDenied(error)
        ? <a href={`/signin-with-chatgpt?return_to=${encodeURIComponent(returnTo)}`}>Entrar no HUB</a>
        : <button type="button" className="hub-outline" onClick={refresh}>Tentar novamente</button>}</>}
      {!loading && !error && data && (!data.accounts.length
        ? <div className="hub-empty"><Inbox size={24} aria-hidden="true" /><b>Nenhum cliente disponível</b><p>Escolha um cliente ativo para vincular a tarefa.</p><a href="/carteira?vista=contas">Abrir carteira</a></div>
        : <CaptureForm key={data.me} data={data} busy={busy} setBusy={setBusy} saved={saved} />)}
    </div>
  </dialog>;
}

function captureInitial(data: Delivery, key: string) {
  const draft = readFormDraft(key);
  return {
    id: draft?.id ?? crypto.randomUUID(),
    fields: {
      title: draft?.fields.title ?? "",
      company: data.accounts.some((account) => account.id === draft?.fields.company)
        ? draft!.fields.company
        : data.accounts.length === 1 ? data.accounts[0].id : "",
      due: draft?.fields.due || data.today,
      kind: taskKinds.find((kind) => kind === draft?.fields.kind) ?? "Solicitação",
      estimate: draft?.fields.estimate ?? "",
    },
  };
}

function CaptureForm({ data, busy, setBusy, saved }: { data: Delivery; busy: boolean; setBusy: (value: boolean) => void; saved: () => void }) {
  const key = `hub:p02:capture:${data.me}`;
  const [draft, setDraft] = useState(() => captureInitial(data, key));
  const [draftSaved, setDraftSaved] = useState(() => !!readFormDraft(key));
  const [error, setError] = useState("");
  const [options, setOptions] = useState(() => !!draft.fields.estimate || draft.fields.due !== data.today || draft.fields.kind !== "Solicitação");
  const { fields } = draft;
  useEffect(() => {
    if (document.activeElement?.id === "hub-capture-title") document.getElementById("hub-capture-text")?.focus({ preventScroll: true });
  }, []);
  function change(patch: Partial<typeof fields>) {
    const next = { ...draft, fields: { ...fields, ...patch } };
    setDraft(next);
    setDraftSaved(storeFormDraft(key, next));
    setError("");
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (!fields.title.trim()) {
      setError("Descreva a tarefa antes de salvar.");
      document.getElementById("hub-capture-text")?.focus();
      return;
    }
    setBusy(true);
    setError("");
    try {
      await writeWorkspace("/api/execucao", {
        action: "create", id: draft.id, company: fields.company, owner: data.me,
        title: fields.title.trim(), kind: fields.kind, due: fields.due, estimate: fields.estimate ? Number(fields.estimate) : null,
      }, saveError);
      storeFormDraft(key, null);
      saved();
    } catch (problem) {
      setError(workspaceError(problem, saveError).message);
      setBusy(false);
    }
  }

  return <form onSubmit={submit} aria-busy={busy}>
    <fieldset disabled={busy} className="hub-capture-fields">
      <label htmlFor="hub-capture-text">Tarefa <span aria-hidden="true">*</span></label>
      <textarea id="hub-capture-text" name="title" placeholder="O que precisa ser feito?" rows={3} maxLength={240} value={fields.title} onChange={(e) => change({ title: e.target.value })} required />
      <label>Cliente <span aria-hidden="true">*</span>
        <select value={fields.company} required onChange={(e) => change({ company: e.target.value })}><option value="">Selecione um cliente</option>
          {data.accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
        </select>
      </label>
      <div className="hub-disclosure">
        <button type="button" aria-expanded={options} aria-controls="hub-capture-options" onClick={() => {
          const inputs = Array.from(document.querySelectorAll<HTMLInputElement>("#hub-capture-options input"));
          const invalid = options && inputs.find((input) => !input.validity.valid);
          if (invalid) invalid.reportValidity();
          else setOptions(!options);
        }}><CalendarDays size={17} aria-hidden="true" /> Opções da tarefa</button>
        <div id="hub-capture-options" hidden={!options}>
          <SelectionCards compact legend="Tipo" items={kinds} value={fields.kind} onChange={(kind) => change({ kind: kind as typeof fields.kind })} />
          <div className="hub-capture-schedule">
            <label>Prazo <input type="date" required value={fields.due} onChange={(e) => change({ due: e.target.value })} /></label>
            <label>Estimativa (minutos) <input type="number" min={0} max={100000} step={1} value={fields.estimate} onChange={(e) => change({ estimate: e.target.value })} /></label>
          </div>
          <label className="hub-slider-label">Ajuste rápido da estimativa
            <input type="range" min={0} max={480} value={Math.min(480, Number(fields.estimate))} onChange={(e) => change({ estimate: e.target.value })} />
          </label>
        </div>
      </div>
    </fieldset>
    {error && <FormMessage>{error}</FormMessage>}
    <button className="hub-capture-button hub-capture-submit" disabled={busy}><Inbox size={21} aria-hidden="true" />{busy ? "Salvando…" : "Salvar tarefa em Execução"}</button>
    <div className="hub-capture-hint"><span role="status">{draftSaved ? "Rascunho salvo nesta aba" : "Responsável: você"}</span><span><kbd>Esc</kbd> Fechar</span></div>
  </form>;
}
