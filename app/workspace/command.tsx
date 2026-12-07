"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, Search, X } from "lucide-react";
import { normalize } from "../crm/model";
import { requestWorkspace, workspaceError } from "./http";
import "./command.css";

type Result = { id: string; title: string; detail: string | null; kind: string; href: string };

const links = [
  ["Criar oportunidade", "/crm?acao=nova"],
  ["Registrar decisão", ""],
  ["Hoje", "/"],
  ["Caixa de entrada", "/caixa-de-entrada"],
  ["Anotações", "/anotacoes"],
  ["CRM comercial", "/crm"],
  ["Clientes", "/carteira?vista=contas"],
  ["Hub de Conteúdo", "/conteudo"],
  ["Biblioteca Criativa", "/conteudo?vista=biblioteca"],
  ["Radar de novidades", "/radar/fontes"],
  ["Integrações", "/integracoes"],
  ["Execução", "/execucao"],
  ["Performance", "/performance"],
  ["Memória de experimentos", "/experimentos"],
];

export function CommandButton({ compact = false }: { compact?: boolean }) {
  return <button type="button" className={compact ? "crm-secondary workspace-command" : "crm-search workspace-search workspace-command"}
    aria-haspopup="dialog" aria-controls="workspace-command" aria-keyshortcuts="Meta+K Control+K" onClick={() => window.dispatchEvent(new Event("eba:command"))}>
    <Search size={17} aria-hidden="true" /><span>{compact ? "Buscar" : "Buscar no HUB EBA"}</span><kbd>⌘K</kbd>
  </button>;
}

export function WorkspaceCommand() {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [term, setTerm] = useState("");
  const [state, setState] = useState<{ key: string; results?: Result[]; error?: string; status?: number }>();
  const [attempt, setAttempt] = useState(0);
  const search = term.trim();
  const key = (choosing ? "client:" : "all:") + search;
  const active = open && (choosing || search.length >= 2);
  const visible = state?.key === key ? state : undefined;
  const normalized = normalize(search);
  const actions = choosing ? [] : links.filter(([title]) => normalize(title).includes(normalized));

  useEffect(() => {
    const show = () => {
      if (document.querySelector("dialog[open]") && !dialog.current?.open) return;
      if (!dialog.current?.open) {
        dialog.current?.showModal();
        setOpen(true);
      }
      input.current?.focus();
    };
    const shortcut = (event: KeyboardEvent) => {
      if (!event.defaultPrevented && !event.isComposing && !event.repeat && !event.altKey &&
        (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        show();
      }
    };
    window.addEventListener("eba:command", show);
    window.addEventListener("keydown", shortcut);
    return () => {
      window.removeEventListener("eba:command", show);
      window.removeEventListener("keydown", shortcut);
    };
  }, []);

  useEffect(() => {
    if (!active) return;
    const abort = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({ q: search, tipo: choosing ? "clientes" : "" });
        const body = await requestWorkspace<{ results: Result[] }>("/api/busca?" + params, "A busca está indisponível.", { signal: abort.signal });
        if (!abort.signal.aborted) setState({ key, results: body.results });
      } catch (problem) {
        const error = workspaceError(problem, "A busca está indisponível.");
        if (!abort.signal.aborted) setState({ key, error: error.message, status: error.status });
      }
    }, 180);
    return () => { clearTimeout(timer); abort.abort(); };
  }, [active, key, search, choosing, attempt]);

  return <dialog id="workspace-command" ref={dialog} className="workspace-command-dialog" aria-labelledby="workspace-command-title" onKeyDown={(event) => {
    if (event.nativeEvent.isComposing || event.altKey || event.metaKey || event.ctrlKey || !["ArrowDown", "ArrowUp", "Enter"].includes(event.key)) return;
    const actions = [...event.currentTarget.querySelectorAll<HTMLElement>(".workspace-command-results li :is(a, button)")];
    if (!actions.length) return;
    const focused = actions.indexOf(document.activeElement as HTMLElement);
    if (event.key === "Enter" && document.activeElement === input.current) {
      event.preventDefault();
      actions[0].click();
    } else if (event.key !== "Enter" && (focused >= 0 || document.activeElement === input.current)) {
      event.preventDefault();
      const next = event.key === "ArrowDown" ? focused + 1 : focused === -1 ? actions.length - 1 : focused - 1;
      if (next < 0 || next >= actions.length) input.current?.focus();
      else actions[next].focus();
    }
  }} onClose={() => {
    setOpen(false); setChoosing(false); setTerm(""); setState(undefined);
  }}>
    <header>{choosing && <button type="button" onClick={() => { setChoosing(false); setTerm(""); input.current?.focus(); }}>Voltar</button>}<h2 id="workspace-command-title">{choosing ? "Escolha o cliente da decisão" : "Buscar ou executar ação"}</h2>
      <button type="button" aria-label="Fechar busca" onClick={() => dialog.current?.close()}><X size={20} /></button></header>
    <label><Search size={18} aria-hidden="true" />
      <input ref={input} type="search" value={term} maxLength={100} onChange={(event) => setTerm(event.target.value)}
        aria-label={choosing ? "Buscar cliente" : "Buscar clientes, oportunidades, decisões e conteúdos"}
        placeholder={choosing ? "Nome do cliente" : "Clientes, oportunidades, decisões e conteúdos"} /></label>
    <div className="workspace-command-results">
      {actions.length > 0 && <ul>{actions.map(([title, href]) => <li key={title}>{href ?
        <a href={href}>{title}<ArrowRight size={16} aria-hidden="true" /></a> :
        <button type="button" onClick={() => { setChoosing(true); setTerm(""); input.current?.focus(); }}>{title}<ArrowRight size={16} aria-hidden="true" /></button>}</li>)}</ul>}
      {!active && search && !actions.length && <p role="status">Digite ao menos dois caracteres.</p>}
      {active && !visible && <p role="status">Buscando…</p>}
      {active && visible?.error && <p role="alert">{visible.error} {visible.status === 401 ? <a href={"/signin-with-chatgpt?" + new URLSearchParams({ return_to: window.location.pathname + window.location.search + window.location.hash })}>Entrar</a> :
        <button type="button" onClick={() => { setState(undefined); setAttempt((count) => count + 1); }}>Tentar novamente</button>}</p>}
      {active && !actions.length && visible?.results?.length === 0 && <p role="status">Nenhum resultado. Tente outro termo.{choosing && <> <a href="/carteira?vista=contas">Ver clientes</a></>}</p>}
      {active && !!visible?.results?.length && <ul>{visible.results.map((result) =>
        <li key={result.href}><a href={result.href}><span><b>{result.title}</b><small>{[result.kind, result.detail].filter(Boolean).join(" · ")}</small></span><ArrowRight size={16} aria-hidden="true" /></a></li>)}</ul>}
    </div>
  </dialog>;
}
