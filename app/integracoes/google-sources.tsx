"use client";

import { useState } from "react";
import { DeleteButton } from "@/components/ui/delete-button";
import { dateLabel } from "../crm/model";
import { googleConnectionsHref, googleSetupHref, providerNames, type GoogleSetup, type Performance } from "../performance/model";
import { workspaceError, writeWorkspace, type WorkspaceRequestError } from "../workspace/http";
import { useWorkspaceQuery } from "../workspace/use-query";
import { GoogleSetupPage } from "./google-setup";
import { GoogleConnect } from "./google-connect";

type Sources = Pick<Performance, "accounts" | "admin" | "sources"> & {
  google?: GoogleSetup;
};

export function GoogleSources({ company, provider, result, showSetup }: { company: string; provider: string; result: string; showSetup: boolean }) {
  const [clientFilter, setClientFilter] = useState(company);
  const query = useWorkspaceQuery<Sources>(showSetup ? "" : "/api/performance?vista=fontes", "Não foi possível carregar as conexões Google.");
  const [busy, setBusy] = useState("");
  const [disconnect, setDisconnect] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState<WorkspaceRequestError>();

  async function manage(action: "sync" | "disconnect", source: string) {
    if (busy) return;
    setBusy(source); setNotice(""); setError(undefined);
    try {
      const response = await writeWorkspace<{ message?: string }>("/api/performance", { action, source }, "Não foi possível atualizar a conexão.");
      setNotice(response.message || (action === "sync" ? "Dados atualizados." : "Coleta automática desativada."));
      setDisconnect("");
      query.refresh();
    } catch (problem) {
      setError(workspaceError(problem, "Não foi possível atualizar a conexão."));
    } finally {
      setBusy("");
    }
  }

  const data = query.data;
  const names = new Map(data?.accounts.map(account => [account.id, account.name]));
  const sources = data?.sources.filter(source => source.provider !== "meta_ads" && (!clientFilter || source.company === clientFilter)) || [];
  if (showSetup) return <GoogleSetupPage company={company} provider={provider} />;

  return <section className="connection-detail google-sources" id="fontes-google" aria-labelledby="google-sources-title">
    <div className="connection-heading">
      <div>
        <h2 id="google-sources-title">Contas Google dos clientes</h2>
        <p>Use as contas próprias dos clientes. Com acesso concedido no Google, você pode conectá-las com o mesmo e-mail da agência.</p>
      </div>
      <div className="google-source-actions">
        {data?.admin && <a className="crm-secondary" href={googleSetupHref(company, provider)}>Configuração da agência</a>}
        <a className="crm-secondary" href={clientFilter ? "/performance?" + new URLSearchParams({ cliente: clientFilter }) : "/performance"}>Ver Performance</a>
      </div>
    </div>
    {query.loading && <p role="status">Carregando conexões…</p>}
    {query.error && <p className="crm-error" role="alert">{query.error.message}{" "}
      {query.error.status === 401 ? <a href="/signin-with-chatgpt?return_to=%2Fintegracoes">Entrar</a> :
        <button type="button" onClick={query.refresh}>Tentar novamente</button>}</p>}
    {error && <p className="crm-error" role="alert">{error.message}</p>}
    {notice && <p role="status">{notice}</p>}
    {data?.admin && data.google && (data.accounts.length > 0 || !data.google.configured) &&
      <GoogleConnect accounts={data.accounts} company={company} initialProvider={provider} result={result} setup={data.google} onSaved={linkedClient => {
        setClientFilter(linkedClient);
        setNotice("Conta conectada. Os dados começarão a aparecer em Performance após a primeira coleta.");
        query.refresh();
      }} />}
    {data?.admin && !data.accounts.length && <p>Cadastre o primeiro cliente no Hub para vincular uma conta Google. <a href="/carteira?vista=contas">Abrir Clientes</a></p>}
    {data && <div className="integration-data">
      <div className="google-account-heading"><h3>Conexões por cliente</h3>
        {data.accounts.length > 1 && <label>Filtrar por cliente <select value={clientFilter} onChange={event => setClientFilter(event.target.value)}>
          <option value="">Todos os clientes</option>{data.accounts.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
        </select></label>}
      </div>
      {sources.length === 0 && <p>{data.admin ? "As contas vinculadas e o andamento da importação aparecerão aqui." :
        "Nenhuma conexão Google disponível para os seus clientes. Um administrador do Hub pode conectar as contas."}</p>}
      {sources.map(row => <article className="integration-data-row" key={row.id}>
        <div>
          <strong>{names.get(row.company)} · {providerNames[row.provider]}</strong>
          <small>{row.name} · {row.resource}</small>
          <small>{row.googleShared && !row.connected ? "Aguardando autorização do serviço" : !row.connected ? "Desconectada" : row.error ? "Coleta com falha" : row.pendingWindows ?
            "Importando · " + row.pendingWindows + " períodos na fila" : row.synced ? "Última coleta " + dateLabel(row.synced) : "Aguardando primeira coleta"}</small>
          {!!row.connected && row.error && <small>{row.error}</small>}
        </div>
        <div className="google-source-actions">
          {!!row.synced && <a className="crm-secondary" href={"/performance?" + new URLSearchParams({ cliente: row.company, fonte: row.id })}>Ver dados</a>}
          {data.admin && (!row.connected || row.error) && <a className="crm-secondary" href={googleConnectionsHref(row.company, row.provider)}>Reconectar</a>}
          {data.admin && !!row.connected && <button type="button" className="crm-secondary" disabled={!!busy}
            onClick={() => void manage("sync", row.id)}>Sincronizar</button>}
          {data.admin && !!(row.connected || row.googleShared) && disconnect !== row.id && <button type="button" className="crm-secondary" disabled={!!busy}
            onClick={() => setDisconnect(row.id)}>Desconectar</button>}
        </div>
        {disconnect === row.id && <div className="google-source-confirmation">
          <p>Encerrar a coleta desta conta?</p>
          <div className="eba-confirm-actions">
            <button type="button" className="crm-secondary" disabled={!!busy} onClick={() => setDisconnect("")}>Cancelar</button>
            <DeleteButton label={"Confirmar desconexão de " + row.name} disabled={!!busy}
              onClick={() => void manage("disconnect", row.id)} />
          </div>
        </div>}
      </article>)}
    </div>}
  </section>;
}
