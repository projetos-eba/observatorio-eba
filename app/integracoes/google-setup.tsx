"use client";

import { useState, type FormEvent } from "react";
import { googleConnectionsHref, providerNames, type GoogleProvider, type GoogleSetup } from "../performance/model";
import { workspaceError, writeWorkspace } from "../workspace/http";
import { useWorkspaceQuery } from "../workspace/use-query";
import { GoogleCloudGuide } from "./google-guide";

const setupUrl = "/api/integracoes/google/configuracao";

export function GoogleSetupPage({ company, provider }: { company: string; provider: string }) {
  const query = useWorkspaceQuery<GoogleSetup>(setupUrl, "Não foi possível carregar a configuração do Google.");
  const [affected, setAffected] = useState<GoogleProvider[]>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!query.data || busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await writeWorkspace<{ confirmationRequired: boolean; services?: GoogleProvider[] }>(setupUrl, {
        email: data.get("email"), clientId: data.get("clientId") || undefined, clientSecret: data.get("clientSecret") || undefined,
        revision: query.data.revision, confirm: data.get("confirm") === "on",
      }, "Não foi possível salvar a configuração.");
      if (response.confirmationRequired) setAffected(response.services || []);
      else {
        setAffected(undefined);
        form.reset();
        setNotice("Configuração salva. Volte às contas dos clientes e autorize o primeiro serviço com o e-mail cadastrado.");
        query.refresh();
      }
    } catch (problem) {
      setError(workspaceError(problem, "Não foi possível salvar a configuração.").message);
    } finally {
      setBusy(false);
    }
  }

  return <section className="connection-detail google-sources" id="configuracao-google" aria-labelledby="google-setup-title">
    <div className="connection-heading">
      <div><h2 id="google-setup-title">Configuração da agência</h2><p>Faça esta configuração uma vez para usar o Google no Hub.</p></div>
      <a className="crm-secondary" href={googleConnectionsHref(company, provider)}>Voltar às contas dos clientes</a>
    </div>
    {query.loading && <p role="status">Carregando configuração…</p>}
    {query.error && <p className="crm-error" role="alert">{query.error.message}{" "}
      {query.error.status >= 500 && <button type="button" onClick={query.refresh}>Tentar novamente</button>}</p>}
    {query.data && <>
      <GoogleCloudGuide />
      <div className="google-connect-flow">
        <h3>Salvar as credenciais no Hub</h3>
        <p>Use o e-mail da EBA que receberá as permissões dos clientes. O Hub protege o segredo no servidor.</p>
        <form className="google-setup-form delivery-form" onSubmit={event => void save(event)} key={query.data.revision}
          onChange={() => { if (affected && !busy) setAffected(undefined); }}>
          <label>E-mail oficial da agência<input name="email" type="email" autoComplete="email" defaultValue={query.data.email} maxLength={254} required /></label>
          <label>ID do cliente OAuth<input name="clientId" autoComplete="off" maxLength={500} required={!query.data.configured}
            placeholder={query.data.configured ? "Deixe em branco para manter o ID atual" : "…apps.googleusercontent.com"} /></label>
          <label>{query.data.configured ? "Novo segredo do cliente OAuth" : "Segredo do cliente OAuth"}<input name="clientSecret" type="password" autoComplete="new-password"
            maxLength={500} required={!query.data.configured} placeholder={query.data.configured ? "Deixe em branco para manter o segredo atual" : undefined} /></label>
          {affected && <div className="google-setup">
            <p>{affected.length > 0 ? "Autorize novamente: " + affected.map(service => providerNames[service]).join(", ") + ". Os vínculos e o histórico serão preservados." :
              "Confirme a substituição da configuração da agência."}</p>
            <label className="google-confirm"><input name="confirm" type="checkbox" required onChange={event => event.stopPropagation()} /> Confirmo a substituição</label>
          </div>}
          {!query.data.vault && <p role="alert">O cofre do Hub precisa estar disponível para salvar a configuração.</p>}
          <button className="crm-primary" disabled={busy || query.loading || !query.data.vault}>{busy ? "Salvando…" : "Salvar configuração"}</button>
        </form>
        {error && <p className="crm-error" role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
      </div>
    </>}
  </section>;
}
