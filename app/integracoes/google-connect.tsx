"use client";

import { useState, type FormEvent } from "react";
import { googleConnectionsHref, googleSetupHref, providerNames, type GoogleProvider, type GoogleResource, type GoogleSetup } from "../performance/model";
import { workspaceError, writeWorkspace } from "../workspace/http";
import { useWorkspaceQuery } from "../workspace/use-query";
import { GoogleAccessGuide } from "./google-guide";
import { ConnectProgress } from "./connect-p14";

const serviceLabels: Record<GoogleProvider, string> = {
  google_ads: "Google Ads · Anúncios e investimento",
  ga4: "Google Analytics 4 · Visitas e eventos do site",
  search_console: "Search Console · Desempenho na busca",
};

type Props = {
  accounts: { id: string; name: string }[];
  company: string;
  initialProvider: string;
  result: string;
  setup: GoogleSetup;
  onSaved: (company: string) => void;
};

export function GoogleConnect({ accounts, company, initialProvider, result, setup, onSaved }: Props) {
  const [client, setClient] = useState(accounts.some(row => row.id === company) ? company : accounts.length === 1 ? accounts[0].id : "");
  const [provider, setProvider] = useState<GoogleProvider | "">(Object.hasOwn(serviceLabels, initialProvider) ? initialProvider as GoogleProvider : "");
  const [selection, setSelection] = useState("");
  const [filter, setFilter] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [callback, setCallback] = useState(result);
  const ready = setup.configured && setup.vault;
  const authorized = !!provider && setup.services[provider] === "authorized";
  const query = useWorkspaceQuery<{ resources: GoogleResource[] }>(
    ready && client && authorized ? "/api/performance/google?" + new URLSearchParams({ provider }) : "",
    "Não foi possível listar as contas do Google.",
  );
  const rows = query.data?.resources || [];
  const matches = rows.map((row, index) => ({ row, index })).filter(({ row }) =>
    [row.name, row.resource].some(value => value.toLocaleLowerCase("pt-BR").includes(filter.trim().toLocaleLowerCase("pt-BR"))));
  const selected = selection === "" ? undefined : rows[Number(selection)];
  const needsConsent = !authorized || query.error?.status === 409;
  const clientName = accounts.find(row => row.id === client)?.name;

  function resetChoice() {
    setSelection(""); setFilter(""); setError(""); setCallback("");
  }

  async function authorize() {
    if (!provider || !client || busy) return;
    setBusy(true); setError(""); setCallback("");
    try {
      const response = await writeWorkspace<{ authorizationUrl: string }>("/api/performance/google", {
        action: "authorize", provider, company: client,
      }, "Não foi possível abrir a autorização.");
      window.location.assign(response.authorizationUrl);
    } catch (problem) {
      setError(workspaceError(problem, "Não foi possível abrir a autorização.").message);
      setBusy(false);
    }
  }

  async function link(event: FormEvent<HTMLFormElement>, direct = false) {
    event.preventDefault();
    if (!client || !provider || busy || !authorized) return;
    const data = new FormData(event.currentTarget);
    const digits = (name: string) => String(data.get(name) || "").trim().replaceAll("-", "");
    const resource = direct ? digits("resourceId") : selected?.resource;
    const manager = direct ? digits("managerId") : selected?.manager;
    if (!resource) return;
    setBusy(true); setError(""); setCallback("");
    try {
      await writeWorkspace("/api/performance/google", { action: "link", company: client, provider, resource, manager }, "Não foi possível vincular a conta.");
      setSelection("");
      const url = new URL(googleConnectionsHref(client, provider), window.location.origin);
      window.history.replaceState(null, "", url);
      query.refresh();
      onSaved(client);
    } catch (problem) {
      const failure = workspaceError(problem, "Não foi possível vincular a conta.");
      setError(failure.message);
      if (failure.status === 409) query.refresh();
    } finally {
      setBusy(false);
    }
  }

  if (!ready) return <div className="google-connect-flow">
    <h3>{setup.vault ? "Configure o Google no Hub" : "Cofre indisponível"}</h3>
    <p>{setup.vault ? "Siga o guia para criar o aplicativo e salvar as credenciais da EBA. Faça isso uma vez para todos os clientes." :
      "Fale com o administrador da infraestrutura para liberar o cofre do Hub."}</p>
    <a className="crm-primary" href={googleSetupHref(company, initialProvider)}>Abrir configuração da agência</a>
  </div>;

  return <div className="google-connect-flow">
    <h3>Vincular a conta de um cliente</h3>
    <ConnectProgress step={!client||!provider?0:needsConsent?1:selected?3:2}/>
    <p>As contas ficam em nome do cliente. O Hub usa o acesso que ele concedeu a <strong>{setup.email}</strong>.</p>
    <div className="delivery-form">
      <label>Cliente no Hub<select value={client} disabled={busy} onChange={event => { setClient(event.target.value); resetChoice(); }}>
        <option value="">Escolha o cliente</option>{accounts.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
      </select></label>
      <label>Serviço Google<select value={provider} disabled={busy} onChange={event => { setProvider(event.target.value as GoogleProvider | ""); resetChoice(); }}>
        <option value="">Escolha o tipo de dado</option>{Object.entries(serviceLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
    </div>
    {callback === "servico_autorizado" && provider && <p role="status">{providerNames[provider]} autorizado. Selecione a conta do cliente abaixo.</p>}
    {callback === "email_diferente" && <p className="crm-error" role="alert">Escolha o e-mail oficial da EBA no Google. A autorização precisa ser de {setup.email}.</p>}
    {["negado", "falhou", "autorizado"].includes(callback) && <p role="alert">Inicie a autorização do serviço com a conta oficial da EBA.</p>}
    {error && <p className="crm-error" role="alert">{error}</p>}
    {provider && client && <>
      {needsConsent && <div className="google-setup">
        <p>{setup.services[provider] === "expired" || query.error?.status === 409 ? "Autorize novamente o serviço para retomar a coleta." :
          "Autorize este serviço uma vez com o e-mail da EBA. Depois, use a mesma autorização para as contas que os clientes compartilharem."}</p>
        <button type="button" className="crm-primary" disabled={busy} onClick={() => void authorize()}>{busy ? "Abrindo Google…" : "Autorizar pelo Google"}</button>
      </div>}
      {!needsConsent && <>
        <div className="google-account-heading">
          <h4>Contas disponíveis para {clientName}</h4>
          <button type="button" className="crm-secondary" disabled={query.loading || busy} onClick={() => {
            setSelection(""); query.refresh();
          }}>Atualizar lista</button>
        </div>
        {query.loading && <p role="status">Buscando contas às quais a EBA tem acesso…</p>}
        {query.error && <p className="crm-error" role="alert">{query.error.message}</p>}
        {query.data && !query.loading && !query.error && (rows.length ? <>
          <p>Escolha a conta que pertence ao cliente. A lista reúne as contas que a EBA pode acessar.</p>
          <form className="delivery-form" onSubmit={event => void link(event)}>
            {rows.length > 5 && <label>Buscar por nome ou ID<input type="search" value={filter} onChange={event => {
              setFilter(event.target.value); setSelection("");
            }} /></label>}
            <label>Conta ou propriedade<select value={selection} onChange={event => setSelection(event.target.value)} required>
              <option value="">{matches.length ? "Selecione na lista do Google" : "Nenhuma conta encontrada"}</option>
              {matches.map(({ row, index }) => {
                const belongsElsewhere = !!row.linkedCompany && row.linkedCompany !== client;
                return <option key={row.resource + "/" + (row.manager || "") + "/" + index} value={index} disabled={belongsElsewhere}>
                  {row.name === row.resource ? row.name : row.name + " · " + row.resource}{belongsElsewhere ? " · Vinculada a outro cliente" : ""}
                </option>;
              })}
            </select></label>
            {selected && <p className="google-link-preview">Vincular <strong>{selected.name}</strong> ({selected.resource}) a <strong>{clientName}</strong>.</p>}
            <button className="crm-primary" disabled={busy || !selected}>{busy ? "Vinculando…" : "Vincular e importar"}</button>
          </form>
        </> : <p>Nenhuma conta foi compartilhada com o e-mail da EBA neste serviço. Confira as instruções abaixo e atualize a lista após o cliente conceder acesso.</p>)}
        {provider === "google_ads" && !query.loading && <details className="google-access-guide"><summary>Inserir o ID da conta de anúncios</summary>
          <form className="delivery-form" onSubmit={event => void link(event, true)}>
            <label>ID da conta do cliente<input name="resourceId" inputMode="numeric" placeholder="123-456-7890" required /></label>
            <label>ID do MCC da EBA, se houver<input name="managerId" inputMode="numeric" placeholder="123-456-7890" /></label>
            <button className="crm-primary" disabled={busy}>Verificar e vincular a {clientName}</button>
          </form>
        </details>}
      </>}
      <GoogleAccessGuide key={provider} provider={provider} email={setup.email} />
    </>}
    {!client && <a href="/carteira?vista=contas">Abrir cadastro de clientes</a>}
  </div>;
}
