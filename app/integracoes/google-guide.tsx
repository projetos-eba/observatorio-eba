"use client";

import { useState } from "react";
import { type GoogleProvider } from "../performance/model";

export function CopyText({ value, label }: { value: string; label: string }) {
  const [status, setStatus] = useState("");
  return <>
    <button type="button" className="crm-secondary" onClick={async () => {
      try {
        await navigator.clipboard.writeText(value);
        setStatus("Copiado.");
      } catch {
        setStatus("Selecione o texto acima e copie manualmente.");
      }
    }}>{label}</button>
    {status && <span role="status" className="google-copy-status">{status}</span>}
  </>;
}

export const callback = "https://hub.ebaagencia.com/api/performance/google/callback";
const cloud = "https://console.cloud.google.com";
const apiLinks = [
  ["Google Ads API", "/apis/library/googleads.googleapis.com"],
  ["Google Analytics Admin API", "/apis/library/analyticsadmin.googleapis.com"],
  ["Google Analytics Data API", "/apis/library/analyticsdata.googleapis.com"],
  ["Google Search Console API", "/apis/library/searchconsole.googleapis.com"],
];

export function GoogleCloudGuide() {
  return <ol className="google-guide-steps">
    <li><h3>Escolha um projeto da agência</h3>
      <p>Abra o Google Cloud com uma conta da EBA e crie ou selecione o projeto que será usado pelo Hub.</p>
      <a href={cloud + "/projectselector2/home/dashboard"} target="_blank" rel="noreferrer">Abrir Google Cloud</a>
    </li>
    <li><h3>Ative as quatro APIs</h3>
      <p>No mesmo projeto, abra cada API e clique em <strong>Ativar</strong>.</p>
      <ul>{apiLinks.map(([name, path]) => <li key={name}><a href={cloud + path} target="_blank" rel="noreferrer">{name}</a></li>)}</ul>
      <p>Para ler contas reais de anúncios, solicite acesso <strong>Explorer</strong> ou superior no painel da Google Ads API.</p>
      <a href={cloud + "/apis/api/googleads.googleapis.com/overview"} target="_blank" rel="noreferrer">Abrir painel da Google Ads API</a>
    </li>
    <li><h3>Configure o consentimento</h3>
      <p>No Google Auth Platform, preencha <strong>Branding</strong> e <strong>Público</strong>. Use <strong>Interno</strong> se o projeto estiver na organização Google Workspace da EBA e só pessoas dessa organização autorizarem o Hub. Nos demais casos, use <strong>Externo</strong>.</p>
      <p>Em modo de teste externo, adicione o e-mail da agência como usuário de teste. A autorização expira em sete dias. Para coleta contínua, publique o aplicativo e conclua as verificações que o Google solicitar.</p>
      <details><summary>Permissões que o Hub solicita</summary>
        <ul className="google-scopes">
          <li><code>openid</code> e <code>email</code> para conferir a conta da EBA</li>
          <li><code>https://www.googleapis.com/auth/adwords</code></li>
          <li><code>https://www.googleapis.com/auth/analytics.readonly</code></li>
          <li><code>https://www.googleapis.com/auth/webmasters.readonly</code></li>
        </ul>
      </details>
      <a href={cloud + "/auth/overview"} target="_blank" rel="noreferrer">Abrir Google Auth Platform</a>
    </li>
    <li><h3>Crie o aplicativo da Web</h3>
      <p>Em <strong>Clientes</strong>, clique em <strong>Criar cliente</strong>, escolha <strong>Aplicativo da Web</strong> e adicione este endereço aos <strong>URIs de redirecionamento autorizados</strong>.</p>
      <input className="google-copy-value" aria-label="URI de redirecionamento autorizado" value={callback} readOnly />
      <CopyText value={callback} label="Copiar endereço" />
      <p>Ao concluir, copie o <strong>ID do cliente OAuth</strong> e o <strong>segredo do cliente</strong> para o formulário abaixo.</p>
      <a href={cloud + "/auth/clients"} target="_blank" rel="noreferrer">Abrir clientes OAuth</a>
    </li>
  </ol>;
}

const accessInfo = {
  google_ads: {
    title: "Google Ads",
    link: "https://support.google.com/google-ads/answer/7459601?hl=pt-BR",
    steps: [
      "Peça ao cliente o ID de dez dígitos da conta de anúncios.",
      "No MCC da EBA, abra Contas → Configurações da subconta → + → Vincular conta existente. Informe o ID e envie a solicitação.",
      "O cliente abre a própria conta em Administrador → Acesso e segurança → Administradores e aceita o vínculo com a EBA. O Google pode pedir uma aprovação adicional.",
    ],
    message: (email: string) => "Olá! Pode nos enviar o ID de dez dígitos da sua conta do Google Ads? A EBA enviará uma solicitação de vínculo pelo MCC. Depois, abra Administrador → Acesso e segurança → Administradores na sua conta e aceite a solicitação da EBA. Se preferir, convide " + email + " em Usuários com acesso Somente leitura. A conta permanece em seu nome.",
  },
  ga4: {
    title: "Google Analytics 4",
    link: "https://support.google.com/analytics/answer/9305788?hl=pt-BR",
    steps: [
      "Peça a um administrador para abrir a propriedade do cliente no GA4.",
      "Em Administrador → Gerenciamento de acesso à propriedade, selecione + → Adicionar usuários.",
      "Informe o e-mail da EBA, selecione a função Leitor e clique em Adicionar.",
    ],
    message: (email: string) => "Olá! Na propriedade do seu site no Google Analytics 4, abra Administrador → Gerenciamento de acesso à propriedade → + → Adicionar usuários. Adicione " + email + " com a função Leitor. Assim a EBA poderá importar os indicadores do site para o Hub.",
  },
  search_console: {
    title: "Search Console",
    link: "https://support.google.com/webmasters/answer/7687615?hl=pt-BR",
    steps: [
      "Peça ao proprietário para abrir a propriedade do site no Search Console.",
      "Abra Configurações → Usuários e permissões → Adicionar usuário.",
      "Informe o e-mail da EBA, selecione Usuário restrito e confirme.",
    ],
    message: (email: string) => "Olá! Na propriedade do seu site no Google Search Console, abra Configurações → Usuários e permissões → Adicionar usuário. Adicione " + email + " com a permissão Usuário restrito. Isso permite à EBA ler os dados de desempenho na busca.",
  },
};

export function GoogleAccessGuide({ provider, email }: { provider: GoogleProvider; email: string }) {
  const guide = accessInfo[provider];
  const message = guide.message(email);
  return <details className="google-access-guide">
    <summary>Como pedir acesso ao cliente</summary>
    <h4>{guide.title}</h4>
    <ol>{guide.steps.map(step => <li key={step}>{step}</li>)}</ol>
    {provider === "google_ads" && <p>Como alternativa, o cliente pode abrir a aba <strong>Usuários</strong> em <strong>Acesso e segurança</strong> e convidar o e-mail da EBA com acesso <strong>Somente leitura</strong>.</p>}
    <a href={guide.link} target="_blank" rel="noreferrer">Ver instruções oficiais do Google</a>
    <label className="google-message">Mensagem para o cliente<textarea readOnly rows={4} value={message} /></label>
    <CopyText value={message} label="Copiar mensagem" />
  </details>;
}
