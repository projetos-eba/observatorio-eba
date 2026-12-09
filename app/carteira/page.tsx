/* eslint-disable @next/next/no-html-link-for-pages -- Use native navigation for the Cloudflare Pages build. */
"use client";

import { AccentSurface } from "../workspace/accent-surface";

import { CommandButton } from "../workspace/command";
import { CaptureButton } from "../workspace/capture";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  BriefcaseBusiness,
  CalendarDays,
  ClipboardList,
  FolderOpen,
  RefreshCw,
  Search,
  Plus,
  Upload,
  UsersRound,
} from "lucide-react";
import { normalize } from "../crm/model";
import {
  agenda,
  monday,
  niches,
  offsetDay,
  pico,
  profileFor,
  templates,
  today,
  weekLabel,
  type Portfolio,
} from "./model";
import { PortfolioForm, type Modal } from "./forms";
import {
  accountUrl,
  AgendaList,
  Archive,
  Blank,
} from "./views";
import { WorkspaceBrand, WorkspaceMobileNavigation, WorkspaceNavigation, WorkspaceShell } from "../workspace/shell";
import { CustomerProfile, openCustomerTab } from "./profile";
import { useP10 } from "./p10-data";
import { ClientPortfolio, conditions, DecisionBoard, PortfolioStats } from "./p10-portfolio";
import { MinutesDesk } from "./p10-minutes";
import { OnboardingWizard } from "./p10-plans";
import "../crm/workspace.css";
import "../workspace/operation.css";
import "./workspace.css";
import "./profile.css";
import "./p10.css";

const tabs = [
  {
    id: "pauta",
    label: "Pauta de decisões",
    icon: CalendarDays,
    url: "/carteira",
  },
  {
    id: "contas",
    label: "Carteira de clientes",
    icon: UsersRound,
    url: "/carteira?vista=contas",
  },
  { id: "atas", label: "Atas e revisões", icon: FolderOpen, url: "/carteira?vista=atas" },
];
type Location = { view: string; company: string; minutes: string };
function getLocation(): Location {
  const query = new URLSearchParams(window.location.search),
    view = query.get("vista");
  return {
    view: view === "contas" || view === "atas" ? view : "pauta",
    company: query.get("conta") || "",
    minutes: query.get("ata") || "",
  };
}
export default function PortfolioPage() {
  const [location, setLocation] = useState<Location>({
    view: "pauta",
    company: "",
    minutes: "",
  });
  const [onboarding, setOnboarding] = useState<{ account?: Portfolio["accounts"][number] }>();
  const [statusFilter, setStatusFilter] = useState("");
  const p10 = useP10(location.company, location.minutes);
  const [data, setData] = useState<Portfolio | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [login, setLogin] = useState(false);
  const [modal, setModal] = useState<{
    form: Modal;
    snapshot: Portfolio;
  } | null>(null);
  const [niche, setNiche] = useState(""),
    [member, setMember] = useState(""),
    [stage, setStage] = useState(""),
    [query, setQuery] = useState("");
  const [message, setMessage] = useState(""),
    [linkBusy, setLinkBusy] = useState(false);
  const generation = useRef({ request: 0 });
  const pending = useRef<{ body: string; token: string } | null>(null);
  const refresh = useCallback(async () => {
    const active = ++generation.current.request;
    setLoading(true);
    try {
      const company = getLocation().company;
      const response = await fetch("/api/carteira" + (company ? "?" + new URLSearchParams({ conta: company }) : ""), { cache: "no-store" });
      if (active !== generation.current.request) return;
      if (response.status === 401 || response.status === 403) {
        setData(null);
        setModal(null);
        setLogin(true);
        setError("");
        return;
      }
      if (!response.ok) throw Error("Não foi possível carregar a Carteira.");
      const content = (await response.json()) as Portfolio;
      if (active === generation.current.request) {
        setData(content);
        setError("");
        setLogin(false);
      }
    } catch (e) {
      if (active === generation.current.request) {
        setError(
          e instanceof Error
            ? e.message
            : "Não foi possível carregar a Carteira.",
        );
        throw e;
      }
    } finally {
      if (active === generation.current.request) setLoading(false);
    }
  }, []);
  useEffect(() => {
    const sync = () => setLocation(getLocation());
    const restoreNavigation = () => { sync(); refresh().catch(() => {}); };
    const requests = generation.current;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      sync();
      refresh().catch(() => {});
    });
    window.addEventListener("popstate", restoreNavigation);
    document.title = "Clientes · EBA Growth";
    return () => {
      active = false;
      requests.request++;
      window.removeEventListener("popstate", restoreNavigation);
    };
  }, [refresh]);
  useEffect(() => {
    if (message !== "Alterações salvas.") return;
    const timeout = setTimeout(() => setMessage(""), 4200);
    return () => clearTimeout(timeout);
  }, [message]);
  function open(form: Modal) {
    if (data) {
      pending.current = null;
      setModal({ form, snapshot: data });
    }
  }
  async function send(change: Record<string, unknown>, version: number) {
    const body = JSON.stringify({ version, change });
    if (pending.current?.body !== body)
      pending.current = { body, token: crypto.randomUUID() };
    const response = await fetch("/api/carteira", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: pending.current.token, version, change }),
    });
    const result = (await response.json()) as { error?: string };
    if (!response.ok) {
      if (response.status === 409) await refresh().catch(() => {});
      throw Error(
        response.status === 409
          ? "A Carteira mudou. Feche o formulário e abra novamente para conferir os dados."
          : result.error || "Falha ao salvar.",
      );
    }
    const submitted = pending.current.token;
    await refresh();
    if (change.minute) await p10.refresh();
    pending.current = null;
    if (location.company && change.kind === "measure" && Array.isArray(change.rows)) {
      const measurement = change.rows.find((row) => row.company === location.company);
      if (measurement) openCustomerTab(accountUrl(location.company) + "&aba=resultados&semana=" + measurement.week + "#medicao-" + measurement.week);
    }
    if (location.company && change.kind === "decision" && !change.minute)
      openCustomerTab(accountUrl(location.company) + "&aba=plano#decisao-" + submitted);
    setMessage(
      change.kind === "close"
        ? "Ata fechada e guardada."
        : change.kind === "link"
          ? change.linked
            ? "Análise vinculada à conta."
            : "Vínculo removido."
          : "Alterações salvas.",
    );
  }
  const day = today(),
    week = monday(day),
    last = offsetDay(week, -7);
  const closed = data?.minutes.find((m) => m.week === week);
  const { view, company, minutes } = location;
  const account = data?.accounts.find((a) => a.company === company);
  const archive = data?.minutes.find((m) => m.week === minutes);
  const editingMinute = view === "atas" && !!p10.data?.records.minute.some((m) => m.id === minutes);
  const rows = data ? agenda(data, week, day) : [];
  const matches = (id: string, name: string) => {
    const profile = data && profileFor(data, id);
    const owner =
      profile?.owner ||
      data?.accounts.find((a) => a.company === id)?.contracts[0]?.lead;
    return (
      (!niche || profile?.niche === niche) &&
      (!member || owner === member) &&
      (!stage || profile?.stage === stage) &&
      normalize(name).includes(normalize(query))
    );
  };
  const filtered = rows.filter((r) => matches(r.company, r.name));
  const accountRows =
    data?.accounts.filter((a) => matches(a.company, a.name)) || [];
  function refreshP10() {
    refresh().catch(() => {});
    void p10.refresh();
  }
  const setup = onboarding && data && <OnboardingWizard account={onboarding.account} data={data} p10={p10.data}
    saved={(company) => {
      setOnboarding(undefined);
      if (company) window.location.assign(accountUrl(company));
      else refreshP10();
    }} />;
  const emptyClients = view === "contas" && data?.accounts.length === 0;
  const filteredClients = !!(query || niche || member || stage || statusFilter);
  const heading = view === "pauta" ? "Pauta de decisões" : view === "contas" ? "Carteira de clientes" : "Atas e revisões";
  const form = modal && <PortfolioForm modal={modal.form} data={modal.snapshot} close={() => setModal(null)}
    save={(change) => send(change, modal.snapshot.version)} />;
  const toast = message && <div className="crm-toast" role="status">
    <button onClick={() => setMessage("")} aria-label="Dispensar aviso">{message}</button>
  </div>;
  if (view === "contas" && company) {
    return <WorkspaceShell current="/carteira" canTrash={data?.canTrash} title={account?.name || "Ficha do cliente"}
      name={data?.members.find((item) => item.id === data.me)?.name}>
      {error && <p className="crm-error" role="alert">{error} <button onClick={() => refresh().catch(() => {})}>Tentar novamente</button></p>}
      {account && data ? <CustomerProfile key={company} account={account} data={data} p10={p10.data} refreshP10={refreshP10}
        configure={() => setOnboarding({ account })} afterArchive={() => refresh().catch(() => {})} show={open} link={(signal, linked) => {
        if (linkBusy) return;
        setLinkBusy(true);
        send({ kind: "link", company, signal, linked }, data.version)
          .catch((e) => setMessage(e instanceof Error ? e.message : "Falha ao salvar."))
          .finally(() => setLinkBusy(false));
      }} /> : login ? <section className="crm-access">
        <p>Entre com a conta convidada para acessar a ficha do cliente.</p>
        <a className="crm-primary" href={"/signin-with-chatgpt?return_to=" + encodeURIComponent(window.location.pathname + window.location.search + window.location.hash)}>Entrar <ArrowUpRight size={15} /></a>
      </section> : loading ? <p role="status">Carregando ficha…</p> : !error && <Blank title="Conta indisponível" text="Confira se a conta está na sua carteira.">
        <a className="crm-secondary" href="/carteira?vista=contas">Ver contas</a>
      </Blank>}
      {p10.error && <p className="crm-error" role="alert">{p10.error} <button onClick={() => void p10.refresh()}>Tentar novamente</button></p>}
      {form}{setup}{toast}
    </WorkspaceShell>;
  }
  const navigation = tabs.map(({ id, label, icon: Icon, url }) => (
    <a key={id} href={url} aria-current={view === id ? "page" : undefined}>
      <Icon size={17} />
      {label}
    </a>
  ));
  return (
    <div className="crm-space portfolio">
      <a className="skip" href="#portfolio-main">
        Ir ao conteúdo
      </a>
      <aside className="crm-side hub-sidebar">
        <WorkspaceBrand />
        <WorkspaceNavigation current="/carteira" canTrash={data?.canTrash}>{navigation}</WorkspaceNavigation>
      </aside>
      <main id="portfolio-main" className="crm-main">
        <header className="crm-bar">
          <WorkspaceMobileNavigation current="/carteira" canTrash={data?.canTrash}>{navigation}</WorkspaceMobileNavigation>
          <CommandButton compact />
          <CaptureButton />
          <a href="/crm">CRM comercial</a>
          <span className="portfolio-breadcrumb">/</span>
          <b>Carteira</b><a href="/conteudo">Hub de Conteúdo</a>
          {data && (
            <span>{data.members.find((m) => m.id === data.me)?.name}</span>
          )}
        </header>
        <div className={`crm-inner portfolio-inner${emptyClients ? " p10-empty-portfolio" : ""}`}>
          <nav className="crm-mobile-nav" aria-label="Vistas da Carteira">
            {navigation}
          </nav>
          {!editingMinute && <AccentSurface variant={view === "contas" && !emptyClients ? "wave" : undefined}
            tone={view === "contas" && !emptyClients ? undefined : "quiet"}
            className={`crm-intro portfolio-intro p10-hero${emptyClients ? " p10-empty-heading" : ""}`}>
            {emptyClients && <span className="p10-icon" aria-hidden="true"><UsersRound size={26} /></span>}
            <div>
              {!emptyClients && <span className="eyebrow">
                <span className="crm-light" /> Carteira e Método PICO
              </span>}
              <h1>{heading}{!emptyClients && <em>.</em>}</h1>
              <p>
                {view === "pauta"
                  ? "Prepare a reunião com os dados da conta e leve cada decisão até a revisão."
                  : view === "atas"
                    ? "Recupere o combinado e a evidência registrada em cada reunião."
                    : emptyClients
                      ? "Organize seus clientes, projetos e o acompanhamento estratégico de cada conta."
                      : "Acompanhe contas, indicadores e próximos compromissos."}
              </p>
            </div>
            {data && view === "contas" && data.accounts.length > 0 && <button className="crm-primary" type="button" onClick={() => setOnboarding({})}>
              <Plus size={17} /> {p10.data?.records.onboarding.some((r) => !r.company && !r.data.complete) ? "Continuar cadastro" : "Novo cliente"}</button>}
            {data && view === "pauta" && !account && (
              <button
                className="crm-secondary"
                onClick={() => open({ kind: "import" })}
              >
                <Upload size={15} />
                Importar indicadores
              </button>
            )}
          </AccentSurface>}
          {login && (
            <section className="crm-access">
              <BriefcaseBusiness size={22} />
              <div>
                <h2>Acesso da equipe</h2>
                <p>
                  Entre com a conta da equipe para consultar a Carteira da EBA.
                </p>
              </div>
              <a
                className="crm-primary"
                target="_top"
                href={
                  "/signin-with-chatgpt?return_to=" +
                  encodeURIComponent("/carteira" + window.location.search)
                }
              >
                Entrar na Carteira <ArrowUpRight size={15} />
              </a>
            </section>
          )}
          {error && (
            <div className="crm-error" role="alert">
              {error}{" "}
              <button onClick={() => refresh().catch(() => {})}>
                Tentar novamente
              </button>
            </div>
          )}
          {!data && loading && <p role="status">Carregando a Carteira…</p>}
          {data && (
            <>
              {view === "contas" && !emptyClients && <PortfolioStats data={data} />}
              {p10.error && <p className="crm-error" role="alert">{p10.error} <button onClick={() => void p10.refresh()}>Tentar novamente</button></p>}
              {view !== "atas" && !account && (
                <div className={`portfolio-filters${emptyClients ? " p10-empty-filters" : ""}`}>
                  <label className="crm-search">
                    <Search size={15} />
                    <input
                      type="search"
                      aria-label={view === "contas" ? "Buscar cliente" : "Buscar conta"}
                      placeholder={view === "contas" ? "Buscar cliente…" : "Buscar conta…"}
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                  </label>
                  <label>
                    <span className={emptyClients ? "sr-only" : undefined}>Nicho</span>
                    <select
                      value={niche}
                      onChange={(e) => setNiche(e.target.value)}
                    >
                      <option value="">{emptyClients ? "Nicho" : "Todos"}</option>
                      {niches.map((n) => (
                        <option key={n} value={n}>
                          {templates[n].name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span className={emptyClients ? "sr-only" : undefined}>Responsável</span>
                    <select
                      value={member}
                      onChange={(e) => setMember(e.target.value)}
                    >
                      <option value="">{emptyClients ? "Responsável" : "Todos"}</option>
                      {data.members.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span className={emptyClients ? "sr-only" : undefined}>Etapa PICO</span>
                    <select
                      value={stage}
                      onChange={(e) => setStage(e.target.value)}
                    >
                      <option value="">{emptyClients ? "Etapa PICO" : "Todas"}</option>
                      {pico.map((p) => (
                        <option key={p}>{p}</option>
                      ))}
                    </select>
                  </label>
                  {view === "contas" && !emptyClients && <label>Status<select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                    <option value="">Todos</option>{conditions.map((s) => <option key={s}>{s}</option>)}</select></label>}
                  {(!emptyClients || filteredClients) && <button type="button" className="crm-secondary p10-clear-filters" onClick={() => { setNiche(""); setMember(""); setStage(""); setQuery(""); setStatusFilter(""); }}>Limpar filtros</button>}
                  {!emptyClients && <button
                    className="crm-secondary refresh-portfolio"
                    onClick={() => refresh().catch(() => {})}
                    aria-label="Atualizar Carteira"
                    disabled={loading}
                  >
                    <RefreshCw size={15} />
                  </button>}
                </div>
              )}
              {view === "pauta" && <DecisionBoard data={data} show={open}
                companies={data.accounts.filter((a) => matches(a.company, a.name)).map((a) => a.company)} />}
              {view === "pauta" && (
                <details className="p10-panel p10-weekly"><summary>Pauta da semana · {weekLabel(week)}</summary>
                  <AccentSurface tone="quiet" className="portfolio-pulse" aria-label="Resumo da pauta">
                    <div>
                      <span className="eyebrow">Contas na pauta</span>
                      <b>
                        {String(closed?.items.length ?? rows.length).padStart(
                          2,
                          "0",
                        )}
                      </b>
                    </div>
                    <div>
                      <span className="eyebrow">Semana da reunião</span>
                      <strong>{weekLabel(week)}</strong>
                      <small>Indicadores de {weekLabel(last)}</small>
                    </div>
                    <div>
                      <span className="eyebrow">Situação</span>
                      <strong>
                        {closed ? "Ata fechada" : "Em preparação"}
                      </strong>
                      {closed && (
                        <a
                          className="link-action"
                          href={"/carteira?vista=atas&ata=" + week}
                        >
                          Abrir ata <ArrowUpRight size={15} />
                        </a>
                      )}
                    </div>
                  </AccentSurface>
                  {!closed && (
                    <div className="portfolio-actions">
                      <button
                        className="crm-secondary"
                        onClick={() => open({ kind: "include" })}
                        disabled={!data.accounts.length}
                      >
                        Incluir conta na pauta
                      </button>
                      {data.canClose && <button
                        className="crm-primary"
                        onClick={() => open({ kind: "close" })}
                        disabled={!rows.length}
                      >
                        <ClipboardList size={15} />
                        Fechar pauta
                      </button>}
                    </div>
                  )}

              {closed && rows.length > 0 && (
                <h2 className="portfolio-live-heading">Acompanhamento atual</h2>
              )}
              {filtered.length ? (
                  <AgendaList
                    rows={filtered}
                    data={data}
                    show={open}
                    closed={!!closed}
                  />
                ) : (
                  <Blank
                    title={
                      data.accounts.length
                        ? rows.length
                          ? "Nenhuma conta com estes filtros"
                          : "Pauta em dia"
                        : "A Carteira começa com uma venda ganha"
                    }
                    text={
                      data.accounts.length
                        ? "As pendências das contas e os compromissos da semana aparecem aqui."
                        : "Conclua uma oportunidade no CRM para acompanhar o objetivo e os indicadores da conta."
                    }
                  >
                    {!data.accounts.length && (
                      <a className="crm-primary" href="/crm?vista=funil">
                        Abrir funil comercial <ArrowUpRight size={15} />
                      </a>
                    )}
                  </Blank>
                )}
                </details>
              )}
              {view === "contas" && <ClientPortfolio data={data} accounts={accountRows} p10={p10.data} status={statusFilter}
                onboarding={(account) => setOnboarding({ account })} />}
              {view === "atas" && p10.data && <MinutesDesk data={data} p10={p10.data} selected={minutes} refresh={refreshP10} show={open} />}
              {view === "atas" && (!minutes || archive) && <details className="p10-panel p10-weekly" open={!!archive}>
                <summary>Arquivo de reuniões semanais</summary><Archive data={data} minutes={archive} /></details>}
              {form}{setup}
            </>
          )}
          {toast}
        </div>
        <footer className="crm-foot">
          EBA Growth <ArrowUpRight size={12} /> Carteira
        </footer>
      </main>
    </div>
  );
}
