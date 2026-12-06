"use client";

import { useState } from "react";
import { Copy, ExternalLink, KeyRound } from "lucide-react";
import { DeleteButton } from "@/components/ui/delete-button";
import { useData } from "../conteudo/biblioteca/client";
import { knowledgeApi, knowledgeDoc, museBrand, museSettings, reviewLabels, type MuseSettings } from "../conteudo/biblioteca/knowledge-contract";
import { json, libraryUrl } from "../conteudo/biblioteca/model";
import { fmtDate } from "./model";

export function MuseIntegration() {
  const [page, setPage] = useState(1);
  const [revision, refresh] = useState(0);
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const url = museSettings + "?page=" + page;
  const { data, error: loadError } = useData<MuseSettings>(url, revision);
  const key = data?.key;

  async function change(action: "create" | "revoke") {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (action === "create") {
        const created = await json<{ token: string }>(url, { action });
        setToken(created.token);
      } else {
        await json(url, { action, id: key?.id });
        setToken("");
        setConfirm(false);
        setMessage("Chave revogada.");
      }
      refresh((value) => value + 1);
    } catch (failure) {
      setError((failure as Error).message);
      setConfirm(false);
      refresh((value) => value + 1);
    } finally {
      setBusy(false);
    }
  }

  async function copy(value: string, label: string) {
    setError("");
    try {
      await navigator.clipboard.writeText(value);
      setMessage(label);
    } catch {
      setError("Selecione o texto e copie manualmente.");
    }
  }

  const apiUrl = typeof window === "undefined" ? knowledgeApi : new URL(knowledgeApi, window.location.origin).href;
  return (
    <section className="hub-panel bc-form" aria-labelledby="muse-heading">
      <h3 id="muse-heading"><KeyRound size={18} aria-hidden="true" /> Acesso do Muse AI</h3>
      <p>Importe materiais para revisão e consulte a Biblioteca Criativa da EBA Growth.</p>
      <div className="bc-actions">
        <code aria-label="URL da API">{apiUrl}</code>
        <button type="button" className="crm-secondary" onClick={() => void copy(apiUrl, "URL copiada.")}>
          <Copy size={15} /> Copiar URL
        </button>
        <a className="link-action" href={knowledgeDoc} target="_blank" rel="noreferrer">
          OpenAPI <ExternalLink size={15} />
        </a>
      </div>
      {token && (
        <div className="guide-box bc-form">
          <label>
            Chave de acesso · exibida uma vez
            <input readOnly value={token} autoComplete="off" spellCheck={false} onFocus={(event) => event.currentTarget.select()} />
          </label>
          <div className="bc-actions">
            <button type="button" className="crm-secondary" onClick={() => void copy(token, "Chave copiada.")}>
              <Copy size={15} /> Copiar chave
            </button>
            <button type="button" className="link-action" onClick={() => setToken("")}>Ocultar chave</button>
          </div>
        </div>
      )}
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
      {loadError && (
        <div role="alert">
          <p>{loadError}</p>
          <button type="button" className="crm-secondary" onClick={() => refresh((value) => value + 1)}>Tentar novamente</button>
        </div>
      )}
      {!data && !loadError && <p role="status">Carregando acesso e importações…</p>}
      {data && (
        <>
          {key ? (
            <div className="bc-form">
              <p>Chave ativa desde {fmtDate(key.created)}</p>
              {confirm ? (
                <div>
                  <p>Revogar a chave de acesso ativa?</p>
                  <div className="eba-confirm-actions">
                    <button type="button" className="crm-secondary" disabled={busy} onClick={() => setConfirm(false)}>Cancelar</button>
                    <DeleteButton label="Confirmar revogação" disabled={busy} onClick={() => void change("revoke")} />
                  </div>
                </div>
              ) : (
                <button type="button" className="crm-secondary" disabled={busy} onClick={() => setConfirm(true)}>Revogar chave</button>
              )}
            </div>
          ) : (
            <div className="bc-actions">
              <span>Sem chave ativa</span>
              <button type="button" className="crm-primary" disabled={busy} onClick={() => void change("create")}>Gerar chave de acesso</button>
            </div>
          )}
          <h4>Histórico de importações</h4>
          {data.imports.length ? (
            <ul className="bc-form">
              {data.imports.map((item) => (
                <li key={item.id}>
                  <a className="link-action" href={libraryUrl(museBrand, item.id)}>{item.title}</a>
                  <div><small>{fmtDate(item.imported)} · {reviewLabels[item.status]}</small></div>
                </li>
              ))}
            </ul>
          ) : <p>Nenhuma importação nesta página.</p>}
          {(page > 1 || data.next) && (
            <nav className="bc-actions" aria-label="Páginas do histórico do Muse AI">
              <button type="button" className="crm-secondary" disabled={page === 1 || busy} onClick={() => setPage(page - 1)}>Anterior</button>
              <span>Página {page}</span>
              <button type="button" className="crm-secondary" disabled={!data.next || busy} onClick={() => setPage(page + 1)}>Próxima</button>
            </nav>
          )}
        </>
      )}
    </section>
  );
}
