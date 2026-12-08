"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, ArrowUpRight, BriefcaseBusiness, CalendarDays, Layers3, Plus, Search } from "lucide-react";
import { OpportunityWizard, type CommercialMenu, type ReactivationSeed } from "./p06-wizard";
import { CommercialSettings, FunnelAnalysis } from "./p06-report";
import { CommercialDay, CommercialToday, NextReturns, type QueueFilter } from "./p06-today";
import { criteria, crmDay, originGroup } from "./p06-model";
import { FormHeading, useWorkspaceDialog } from "../workspace/form-patterns";
import { RangeFilter, type RangeValue } from "../workspace/range";
import { useRecordOpened } from "../workspace/record-actions";
import { WorkspaceShell } from "../workspace/shell";
import { CrmForm, type FormKind } from "./forms";
import { Detail } from "./detail";
import { Pipeline, Queue, dealName, matches, queueGroup } from "./views";
import { CompletedSales, JourneyBoard } from "./journey";
import { type Deal, type DealStage, type State, stageDays, stages, today } from "./model";
import { ReactivationAgenda, ReactivationWorkspace, useReactivationAgenda } from "./p07-page";
import { reactivationUrl } from "./p07-model";
import "./workspace.css";
import "../workspace/operation.css";
import "./funnel.css";
import "./journey.css";
import "./p06.css";

const views = { hoje: "Hoje", funil: "Funil comercial", metas: "Modelos e critérios" };
type View = keyof typeof views;
type FunnelSection = "kanban" | "lista" | "concluidas" | "reativacao";
const emptyFilters = { origem: "", responsavel: "", proximo: "" };
type Filters = typeof emptyFilters;
type MoveRequest = { deal: Deal; stage: DealStage; requestId: string; proof: string };
type MoveIssue = { message: string; retry?: MoveRequest };
const queueGroups = ["Pendentes", "Vencidos", "Hoje", "Sem próximo passo"] as const;
function route() {
  const q = new URLSearchParams(location.search);
  const v = q.get("vista");
  const stage = stages.find((item) => item === q.get("etapa")) || "";
  const section = q.get("secao");
  const lower = q.get("mensalMin"), upper = q.get("mensalMax");
  const limits: RangeValue | null = lower !== null && upper !== null && /^\d{1,12}$/.test(lower) && /^\d{1,12}$/.test(upper) && Number(lower) <= Number(upper)
    ? [Number(lower), Number(upper)] : null;
  const date = crmDay.safeParse(q.get("dia")).data ?? today();
  const filter: QueueFilter = queueGroups.find((value) => value === q.get("fila")) || "";
  return {
    view: (v === "contas" || v === "jornada" ? "funil" : v === "metas" || v === "funil" ? v : "hoje") as View,
    funnelSection: (v === "contas" || section === "concluidas" ? "concluidas" :
      section === "reativacao" ? "reativacao" : section === "lista" || (stage && section !== "kanban") ? "lista" : "kanban") as FunnelSection,
    filters: {
      origem: q.get("origem") || "",
      responsavel: q.get("responsavel") || "",
      proximo: ["missing", "defined"].includes(q.get("proximo") || "") ? q.get("proximo")! : "",
    },
    deal: q.get("ficha") || "", event: q.get("evento") || "", stage, query: q.get("busca") || "",
    action: q.get("acao"), draft: q.get("rascunho") || "", date, filter, queue: q.has("fila") || location.hash === "#crm-results",
    reportMonth: q.get("periodo") === "mes" ? date : "", limits,
  };
}
function replaceQuery(values: Record<string, string>) {
  const url = new URL(location.href);
  for (const [key, value] of Object.entries(values)) {
    if (value) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
  }
  history.replaceState(null, "", url);
}

export default function CrmPage() {
  const [s, setState] = useState<State | null>(null),
    [error, setError] = useState(""),
    [auth, setAuth] = useState(false);
  const [view, setView] = useState<View>("hoje"),
    [selected, select] = useState(""),
    [eventId, setEventId] = useState(""),
    [form, setForm] = useState<FormKind | null>(null);
  const [reactivationSeed, setReactivationSeed] = useState<ReactivationSeed>();
  const [wizard, setWizard] = useState<string | null>(null);
  const [menu, setMenu] = useState<CommercialMenu>();
  const [menuError, setMenuError] = useState("");
  const [requestedMove, setRequestedMove] = useState<{ deal: Deal; stage: DealStage; resolve: (success: boolean) => void }>();
  const loadMenu = useCallback(async () => {
    try {
      const response = await fetch("/api/crm/p06", { cache: "no-store" });
      if (!response.ok) throw Error();
      setMenu(await response.json());
      setMenuError("");
    } catch { setMenuError("Não foi possível carregar rascunhos e templates."); }
  }, []);
  const [query, setQuery] = useState(""),
    [mine, setMine] = useState(true),
    [status, setStatus] = useState("Aberto"),
    [stage, setStage] = useState<string>("");
  const [queueFilter, setQueueFilter] = useState<QueueFilter>("");
  const [queueVisible, setQueueVisible] = useState(false);
  const [day, setDay] = useState(today);
  const [reportMonth, setReportMonth] = useState("");
  const [schedulePicker, setSchedulePicker] = useState(false);
  const [scheduleDate, setScheduleDate] = useState("");
  const [monthlyFilter, setMonthlyFilter] = useState<RangeValue | null>(null);
  const [funnelSection, setFunnelSection] = useState<FunnelSection>("kanban");
  const [filters, setFilters] = useState(emptyFilters);
  const [moving, setMoving] = useState<ReadonlySet<string>>(() => new Set());
  const [moveIssue, setMoveIssue] = useState<MoveIssue>();
  const activeMoves = useRef(new Set<string>());
  const moveReceipts = useRef(new Map<string, MoveRequest>());
  const [message, setMessage] = useState(""),
    generation = useRef({ version: 0 });
  const load = useCallback(async () => {
    const n = ++generation.current.version;
    try {
      const id = route().deal;
      const r = await fetch("/api/crm" + (id ? "?" + new URLSearchParams({ ficha: id }) : ""), { cache: "no-store" });
      if (n !== generation.current.version) return;
      if (!r.ok) {
        setAuth(r.status === 401);
        if (r.status === 401 || r.status === 403) {
          setState(null);
          setForm(null);
        }
        throw Error(
          r.status === 401
            ? "Entre com sua conta para abrir sua fila."
            : "Não foi possível carregar os dados da equipe.",
        );
      }
      const data = (await r.json()) as State;
      if (n === generation.current.version) {
        setState(data);
        setAuth(false);
        setError("");
      }
    } catch (e) {
      if (n === generation.current.version) {
        setError(e instanceof Error ? e.message : "Falha de conexão.");
        throw e;
      }
    }
  }, []);
  useEffect(() => {
    const sync = () => {
      const next = route();
      setView(next.view);
      setFunnelSection(next.funnelSection);
      setFilters(next.filters);
      setDay(next.date);
      setQueueFilter(next.filter);
      setQueueVisible(next.queue);
      setReportMonth(next.reportMonth);
      setMonthlyFilter(next.limits);
      if (new URLSearchParams(location.search).get("vista") === "jornada") replaceQuery({ vista: "funil" });
      select(next.deal);
      setEventId(next.event);
      setStage(next.stage);
      setQuery(next.query);
      if (next.query) setMine(false);
      setWizard(next.action === "nova" ? next.draft : null);
      setForm(next.action === "retorno" && next.deal ? "return" : null);
      setScheduleDate("");
    };
    sync();
    document.title = "CRM comercial · EBA Growth";
    const refreshVisible = () => {
      if (document.visibilityState === "visible") load().catch(() => {});
    };
    refreshVisible();
    const timer = window.setInterval(refreshVisible, 60_000);
    window.addEventListener("focus", refreshVisible);
    window.addEventListener("popstate", sync);
    const requests = generation.current;
    return () => {
      requests.version++;
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshVisible);
      window.removeEventListener("popstate", sync);
    };
  }, [load]);
  const authenticated = !!s;
  useEffect(() => {
    if (authenticated) queueMicrotask(() => void loadMenu());
  }, [authenticated, loadMenu]);
  useEffect(() => {
    if (selected) queueMicrotask(() => void load().catch(() => {}));
  }, [selected, load]);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(""), 4200);
    return () => clearTimeout(timer);
  }, [message]);
  function change(v: View, id = "", replace = false, filter = stage, activity = "", section = funnelSection, useMonth = false) {
    const url = new URL(location.href);
    for (const key of ["vista", "ficha", "evento", "etapa", "secao", "acao", "rascunho"]) url.searchParams.delete(key);
    if (!id) url.hash = "";
    if (v !== "hoje") url.searchParams.set("vista", v);
    if (id) url.searchParams.set("ficha", id);
    if (id && activity) url.searchParams.set("evento", activity);
    if (v === "funil" && filter) url.searchParams.set("etapa", filter);
    if (v === "funil" && section !== "kanban") url.searchParams.set("secao", section);
    const historicalMonth = useMonth ? day : view === "funil" && v === "funil" ? reportMonth : "";
    if (historicalMonth) url.searchParams.set("periodo", "mes");
    else url.searchParams.delete("periodo");
    history[replace ? "replaceState" : "pushState"](null, "", url);
    setView(v);
    setFunnelSection(section);
    setStage(v === "funil" ? filter : "");
    setReportMonth(historicalMonth);
    select(id);
    setEventId(activity);
    setForm(null);
    setWizard(null);
  }
  function updateSearch(value: string) {
    setQuery(value);
    replaceQuery({ busca: value });
  }
  function updateFilters(value: Filters) {
    setFilters(value);
    replaceQuery(value);
  }
  function updateMonthly(value: RangeValue | null) {
    setMonthlyFilter(value);
    replaceQuery({ mensalMin: value ? String(value[0]) : "", mensalMax: value ? String(value[1]) : "" });
  }
  function showQueue(filter: QueueFilter, focus = true) {
    setQueueFilter(filter);
    setQueueVisible(true);
    replaceQuery({ fila: filter || "todos" });
    if (focus) requestAnimationFrame(() => {
      const queue = document.getElementById("crm-results");
      queue?.scrollIntoView({ block: "start" });
      queue?.focus({ preventScroll: true });
    });
  }
  async function sendMove(request: MoveRequest) {
    const { deal, stage, requestId, proof } = request;
    if (activeMoves.current.has(deal.id)) return false;
    activeMoves.current.add(deal.id);
    setMoving(new Set(activeMoves.current));
    setMoveIssue(undefined);
    try {
      const response = await fetch("/api/crm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "edit", deal: deal.id, revision: deal.revision, requestId, values: { stage, proof } }),
      });
      if (!response.ok) {
        if (response.status >= 500) {
          setMoveIssue({ message: "Não foi possível confirmar a mudança de etapa. Tente novamente.", retry: request });
          return false;
        }
        moveReceipts.current.delete(deal.id);
        const result = await response.json().catch(() => ({})) as { error?: string };
        if (response.status === 409) {
          setMoveIssue({ message: "A oportunidade mudou em outra sessão. Confira a etapa atual antes de tentar novamente." });
        } else {
          setMoveIssue({ message: result.error || "Não foi possível mudar a etapa." });
        }
        if ([401, 403, 404, 409].includes(response.status)) await load().catch(() => {});
        return false;
      }
      moveReceipts.current.delete(deal.id);
      try {
        await load();
      } catch {
        setMoveIssue({ message: "A mudança foi salva. Atualize o CRM para conferir a etapa." });
        return false;
      }
      setMessage((s ? dealName(s, deal) : "Oportunidade") + " movida para " + stage + ".");
      return true;
    } catch {
      setMoveIssue({ message: "A conexão falhou antes da confirmação. Tente novamente para conferir a mudança.", retry: request });
      return false;
    } finally {
      activeMoves.current.delete(deal.id);
      setMoving(new Set(activeMoves.current));
    }
  }
  function moveDeal(deal: Deal, target: DealStage) {
    const previous = moveReceipts.current.get(deal.id);
    if (previous && previous.stage === target && previous.deal.revision === deal.revision) return sendMove(previous);
    if (activeMoves.current.has(deal.id) || deal.status !== "Aberto" || deal.stage === target) return Promise.resolve(false);
    return new Promise<boolean>((resolve) => setRequestedMove({ deal, stage: target, resolve }));
  }
  const open = (d: Deal) => change(view, d.id);
  const schedule = (d: Deal, date = "") => { open(d); setScheduleDate(date); setForm("schedule"); };
  const active = s?.deals.find((d) => d.id === selected);
  useRecordOpened(active && !active.archivedAt ? {kind:"deal",id:active.id,scope:""} : undefined);
  const operationalDeals = (s?.deals || []).filter((deal) => !deal.archivedAt);
  const openDeals = operationalDeals.filter((deal) => deal.status === "Aberto");
  const owned = openDeals.filter((deal) => !mine || deal.owner === s?.me);
  const origins = [...new Set(operationalDeals.map(({ source }) => source).filter(Boolean))].sort();
  const maximumMonthly = operationalDeals.reduce((max, deal) => Math.max(max, deal.monthly ?? 0), 0);
  const filteredDeals = s ? operationalDeals.filter((deal) => matches(s, deal, query) &&
    (!filters.origem || deal.source === filters.origem) &&
    (!filters.responsavel || deal.owner === filters.responsavel) &&
    (!filters.proximo || (queueGroup(deal, today()) === "Sem próximo passo") === (filters.proximo === "missing")) &&
    (!monthlyFilter || (deal.monthly !== null && deal.monthly >= monthlyFilter[0] && deal.monthly <= monthlyFilter[1]))) : [];
  const boardList = filteredDeals.filter((deal) => deal.status === "Aberto");
  const funnelList = filteredDeals.filter((deal) => (status === "Todos" || deal.status === status) && (!stage || deal.stage === stage));
  const queueList = s ? owned.filter((deal) => {
    const group = queueGroup(deal, day);
    return matches(s, deal, query) && (!queueFilter || queueFilter === group ||
      (queueFilter === "Pendentes" && (group === "Hoje" || group === "Vencidos")));
  }) : [];
  function openWizard(id = "", seed?: ReactivationSeed) {
    setReactivationSeed(seed);
    const url = new URL(location.href);
    url.searchParams.set("acao", "nova");
    if (id) url.searchParams.set("rascunho", id);
    else url.searchParams.delete("rascunho");
    history.pushState(null, "", url);
    setForm(null);
    setWizard(id);
  }
  function closeForm() {
    const url = new URL(location.href);
    if (url.searchParams.has("acao")) {
      url.searchParams.delete("acao");
      url.searchParams.delete("rascunho");
      window.history.replaceState(null, "", url);
    }
    setForm(null);
    setWizard(null);
    setReactivationSeed(undefined);
    void loadMenu();
  }
  const subsections = Object.entries(views).map(([id, label]) =>
    <a key={id} href={id === "hoje" ? "/crm" : "/crm?vista=" + id} aria-current={view === id && (id!=="funil" || funnelSection!=="reativacao") ? "page" : undefined}>{label}</a>
  );
  const revision = s?.deals.map(({ id, revision }) => id + ":" + revision).join(",") ?? "";
  const showingReactivation = view === "funil" && funnelSection === "reativacao";
  const agenda = useReactivationAgenda(day,mine,view==="hoje" && !!s,revision);
  subsections.splice(2,0,<a key="reativacao" href={reactivationUrl} aria-current={showingReactivation?"page":undefined}>Reativação</a>);
  const sortedDelayed = boardList.flatMap((deal) => {
    const age = stageDays(deal.stageSince, today());
    const limit = s?.idleDays?.[originGroup(deal.source)] ?? s?.idleDays?.[""] ?? 14;
    return age !== null && age >= limit ? [{ deal, age }] : [];
  }).sort((a, b) => b.age - a.age || a.deal.id.localeCompare(b.deal.id));
  const sections: { id: FunnelSection; label: string }[] = [
    { id: "kanban", label: "Quadro" }, { id: "lista", label: "Lista" },
    { id: "concluidas", label: "Vendas concluídas" }, { id: "reativacao", label: "Reativação" },
  ];
  return (
    <WorkspaceShell current="/crm" subsections={subsections} name={s?.members.find((member) => member.id === s.me)?.name}>
      {!showingReactivation && <header className="p06-hero">
        <div><p className="eyebrow">Comercial</p>
          <h1>{view === "hoje" ? "Hoje — Rotina comercial" : views[view]}</h1>
          <p>{view === "hoje" ? "Organize, execute e avance nas oportunidades do dia." : view === "funil" ? "Acompanhe as oportunidades e identifique gargalos de conversão." : "Gerencie os modelos de proposta, as metas e os critérios de avanço."}</p>
        </div>
        <div className="p06-hero-actions">
          {view === "hoje" && <CommercialDay day={day} change={(value) => {
            const result = crmDay.safeParse(value);
            if (!result.success) return;
            setDay(result.data);
            replaceQuery({ dia: result.data === today() ? "" : result.data });
          }} />}
          {s && view !== "metas" && !!menu?.drafts.length && <details className="p06-draft-popover">
            <summary>Rascunhos ({menu.drafts.length})</summary>
            <div className="p06-panel" data-eba-surface="soft-light">
              <h3>Oportunidades incompletas</h3>
              <ul className="p06-evidence">{menu.drafts.map((draft) => <li key={draft.id}><span><b>{draft.title || "Oportunidade sem título"}</b><small>Etapa {draft.step + 1} de 4</small></span>
                <button type="button" className="crm-secondary" onClick={(event) => {
                  const disclosure = event.currentTarget.closest("details");
                  if (disclosure) {
                    disclosure.open = false;
                    disclosure.querySelector("summary")?.focus();
                  }
                  openWizard(draft.id);
                }}>Continuar preenchimento <ArrowRight size={15} /></button></li>)}</ul>
            </div>
          </details>}
          {s && <button className="crm-primary" onClick={() => openWizard()}><Plus size={18} /> Nova oportunidade</button>}
        </div>
      </header>}
      <nav aria-label="Navegação comercial" className="p06-mobile-views">{subsections}</nav>
      {auth ? (
        <section className="crm-access" aria-labelledby="crm-access-title">
          <BriefcaseBusiness size={22} />
          <div><h2 id="crm-access-title">Acesso da equipe</h2><p>Entre com a conta convidada para consultar as oportunidades da EBA.</p></div>
          <a className="crm-primary" target="_top" href={"/signin-with-chatgpt?return_to=" + encodeURIComponent("/crm" + location.search)}>
            Entrar no CRM <ArrowUpRight size={15} />
          </a>
        </section>
      ) : error && <div className="crm-error" role="alert">{error} <button onClick={() => load().catch(() => {})}>Tentar novamente</button></div>}
      {!s && !error && <p role="status">Carregando a equipe…</p>}
      {s && <>
        {menuError && <p role="alert">{menuError} <button className="crm-secondary" onClick={() => void loadMenu()}>Tentar novamente</button></p>}
        {view === "hoje" && <>
          <div className="p06-today-tools">
            <label className="hub-switch"><input type="checkbox" role="switch" checked={mine} onChange={(event) => setMine(event.target.checked)} />Só minha fila</label>
            <button type="button" className="operation-action" onClick={() => showQueue("")}>Fila de retornos <ArrowRight size={16} /></button>
          </div>
          <CommercialToday state={s} day={day} deals={owned} portfolio={openDeals} mine={mine} open={open} openRecord={(id) => change(view, id)}
            schedule={() => setSchedulePicker(true)} showQueue={showQueue} revision={revision} reactivation={agenda}
            openFunnel={(target) => change("funil", "", false, target ?? "", "", target ? "lista" : "kanban", true)} />
          {queueVisible && <section id="crm-results" tabIndex={-1} className="p06-panel p06-queue-section" data-eba-surface="soft-light">
            <h2>Fila de retornos</h2>
            <div className="crm-tools operation-tools">
              <label className="crm-search"><Search size={17} aria-hidden="true" />
                <input aria-label="Buscar na fila" type="search" placeholder="Buscar oportunidade" value={query} onChange={(event) => updateSearch(event.target.value)} />
              </label>
              <div className="operation-queue-filters" role="group" aria-label="Prazo do retorno">
                {queueGroups.map((group) => <button className="crm-secondary hub-filter-chip" key={group} type="button"
                  aria-pressed={queueFilter === group} onClick={() => showQueue(queueFilter === group ? "" : group, false)}>{group === "Hoje" ? "No dia" : group}</button>)}
              </div>
            </div>
            {agenda.items.length>0 && <section aria-label="Retornos de reativação"><h3>Retornos de reativação</h3>
              <ReactivationAgenda items={agenda.items.filter(item=>(queueFilter==="Vencidos"?item.due<day:queueFilter==="Hoje"?item.due===day:queueFilter!=="Sem próximo passo") &&
                (!query || item.name.toLowerCase().includes(query.toLowerCase())))} day={day} error={agenda.error} /></section>}
            <Queue state={s} list={queueList} day={day} open={open} filtered={!!query || !!queueFilter}
              follow={(deal) => { open(deal); setForm("return"); }} />
          </section>}
        </>}
        {view === "metas" && <CommercialSettings menu={menu} revision={revision} refresh={() => void loadMenu()} />}
        {showingReactivation && <ReactivationWorkspace state={s} revision={revision}
          open={(id,event)=>change("funil",id,false,"",event??"","reativacao")} create={(seed)=>openWizard("",seed)} />}
        {view === "funil" && !showingReactivation && <div className="p06-stack">
          <div className="p06-funnel-toolbar">
            <div className="crm-switch" role="group" aria-label="Seções do Funil comercial">
              {sections.map(({ id, label }) => <button key={id} type="button" aria-pressed={funnelSection === id}
                onClick={() => change("funil", "", false, id === "lista" ? stage : "", "", id)}>{label}</button>)}
            </div>
            {funnelSection === "kanban" && <a href="#crm-health" className="operation-action p06-health-shortcut">Saúde do funil <ArrowRight size={15} /></a>}
          </div>
          {(funnelSection === "kanban" || funnelSection === "lista") && <section className="p06-panel p06-operational-filters" data-eba-surface="soft-light" aria-label="Filtros das oportunidades">
            <label className="crm-search"><Search size={17} aria-hidden="true" />
              <input aria-label="Buscar no funil" type="search" placeholder="Buscar oportunidade" value={query} onChange={(event) => updateSearch(event.target.value)} />
            </label>
            <label>Origem <select value={filters.origem} onChange={(event) => updateFilters({ ...filters, origem: event.target.value })}>
              <option value="">Todas</option>{filters.origem && !origins.includes(filters.origem) && <option value={filters.origem}>Origem indisponível</option>}
              {origins.map((origin) => <option key={origin}>{origin}</option>)}
            </select></label>
            <label>Responsável <select value={filters.responsavel} onChange={(event) => updateFilters({ ...filters, responsavel: event.target.value })}>
              <option value="">Todos</option>{filters.responsavel && !s.members.some((member) => member.id === filters.responsavel) && <option value={filters.responsavel}>Responsável indisponível</option>}
              {s.members.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select></label>
            <label>Próximo passo <select value={filters.proximo} onChange={(event) => updateFilters({ ...filters, proximo: event.target.value })}>
              <option value="">Todos</option><option value="missing">Sem próximo passo</option><option value="defined">Com retorno definido</option>
            </select></label>
            {funnelSection === "lista" && <><label>Etapa <select value={stage} onChange={(event) => {
                const value = event.target.value;
                setStage(value);
                replaceQuery({ etapa: value });
              }}><option value="">Todas</option>{stages.map((stage) => <option key={stage}>{stage}</option>)}</select></label>
              <label>Situação <select value={status} onChange={(event) => setStatus(event.target.value)}>
                {["Aberto", "Ganho", "Perdido", "Todos"].map((value) => <option key={value}>{value}</option>)}
              </select></label></>}
            {maximumMonthly > 0 && <RangeFilter high={Math.max(maximumMonthly, monthlyFilter?.[1] ?? 0)} value={monthlyFilter} change={updateMonthly} />}
            {(query || stage || monthlyFilter || Object.values(filters).some(Boolean) || (funnelSection === "lista" && status !== "Aberto")) &&
              <button type="button" className="operation-action" onClick={() => {
                updateFilters(emptyFilters); updateSearch(""); updateMonthly(null); setStage(""); setStatus("Aberto"); replaceQuery({ etapa: "" });
              }}>Limpar filtros</button>}
          </section>}
          <section id="crm-results" tabIndex={-1}>
            {funnelSection === "kanban" && <div className="p06-funnel-layout">
              <div className="p06-funnel-work p06-stack">
                {moveIssue && <div className="crm-error journey-issue" role="alert"><span>{moveIssue.message}</span>
                  {moveIssue.retry && <button className="crm-secondary" type="button" onClick={() => { if (moveIssue.retry) void sendMove(moveIssue.retry); }}>Tentar movimentação novamente</button>}</div>}
                <JourneyBoard state={s} list={boardList} open={open} schedule={schedule} move={moveDeal} moving={moving} />
              </div>
              <FunnelAnalysis key={reportMonth} state={s} revision={revision} month={reportMonth || undefined}
                delayed={sortedDelayed} open={(id, event) => change("funil", id, false, stage, event)}
                returns={<NextReturns state={s} deals={boardList} open={open} showAll={() => {
                  updateFilters({ ...filters, proximo: "defined" });
                  change("funil", "", false, "", "", "lista");
                }} />} />
            </div>}
            {funnelSection === "lista" && <section className="p06-panel p06-stack" data-eba-surface="soft-light">
              <div className="p06-panel-heading"><h3>{stage || "Oportunidades"}</h3><span className="p06-tag">{funnelList.length}</span></div>
              <Pipeline state={s} list={funnelList} open={open} showStage={!stage} schedule={schedule} />
            </section>}
            {funnelSection === "concluidas" && <CompletedSales state={s} list={operationalDeals.filter((deal) => deal.status !== "Aberto" && matches(s, deal, query))} open={open} />}
          </section>
        </div>}
        {schedulePicker && <SchedulePicker state={s} deals={owned} close={() => setSchedulePicker(false)} confirm={(deal) => {
          setSchedulePicker(false); schedule(deal, day);
        }} />}
        {selected && !active && <p role="alert">Oportunidade não encontrada. <button onClick={() => change(view)}>Voltar à lista</button></p>}
        {active && <Detail refresh={load} d={active} s={s} close={() => change(view, "", true)} action={setForm} event={eventId} />}
        {requestedMove && <StageMove request={requestedMove} state={s} close={() => { requestedMove.resolve(false); setRequestedMove(undefined); }} confirm={(proof) => {
          const request = { deal: requestedMove.deal, stage: requestedMove.stage, proof, requestId: crypto.randomUUID() };
          moveReceipts.current.set(request.deal.id, request);
          setRequestedMove(undefined);
          void sendMove(request).then(requestedMove.resolve);
        }} />}
        {wizard !== null && <OpportunityWizard key={wizard || "new"} state={s} menu={menu} resume={wizard || undefined} reactivation={reactivationSeed} close={closeForm} saved={async (id) => {
          change(view, id, true);
          await Promise.all([load(), loadMenu()]);
          setMessage("Oportunidade registrada.");
        }} />}
        {form && active && !active.archivedAt && <CrmForm key={form + selected} action={form} deal={active} state={s} scheduleDate={form === "schedule" ? scheduleDate : undefined}
          close={closeForm} refresh={load} saved={async (id) => {
            await load();
            change(view, id, true);
            setMessage("Alterações salvas.");
          }} />}
      </>}
      <div aria-live="polite" className={message ? "crm-toast" : "sr-only"}>{message}</div>
    </WorkspaceShell>
  );
}

function SchedulePicker({ state, deals, close, confirm }: { state: State; deals: Deal[]; close: () => void; confirm: (deal: Deal) => void }) {
  const dialog = useWorkspaceDialog("select");
  const [id, setId] = useState("");
  const deal = deals.find((item) => item.id === id);
  return <dialog className="crm-modal p06-move" ref={dialog} aria-labelledby="p06-schedule-title" onCancel={(event) => { event.preventDefault(); close(); }}>
    <FormHeading id="p06-schedule-title" icon={CalendarDays} title="Agendar retorno" close={close} />
    <form onSubmit={(event) => { event.preventDefault(); if (deal) confirm(deal); }}>
      <div className="p06-panel" data-eba-surface="soft-light">
        <label>Oportunidade <select value={id} onChange={(event) => setId(event.target.value)} required>
          <option value="">Selecione uma oportunidade</option>
          {deals.map((item) => <option key={item.id} value={item.id}>{dealName(state, item)}</option>)}
        </select></label>
      </div>
      <footer><button type="button" className="crm-secondary" onClick={close}>Cancelar</button>
        <button className="crm-primary" disabled={!deal}>Definir retorno</button></footer>
    </form>
  </dialog>;
}

function StageMove({ request, state, close, confirm }: {
  request: { deal: Deal; stage: DealStage }; state: State; close: () => void; confirm: (proof: string) => void;
}) {
  const dialog = useWorkspaceDialog("textarea");
  const [proof, setProof] = useState("");
  const skip = stages.indexOf(request.stage) - stages.indexOf(request.deal.stage as DealStage) > 1;
  return <dialog className="crm-modal p06-move" ref={dialog} aria-labelledby="p06-move-title" onCancel={(event) => { event.preventDefault(); close(); }}>
    <FormHeading id="p06-move-title" icon={Layers3} title={"Mover para " + request.stage} description={dealName(state, request.deal)} close={close} />
    <form onSubmit={(event) => { event.preventDefault(); if (proof.trim()) confirm(proof.trim()); }}>
      <div className="p06-panel p06-stack" data-eba-surface="soft-light"><p>{criteria[request.stage]}</p>
        <label>{skip ? "Evidência e motivo para pular etapas" : "Evidência da etapa"} <textarea rows={4} required maxLength={800} value={proof} onChange={(event) => setProof(event.target.value)} /></label>
      </div>
      <footer><button className="crm-secondary" type="button" onClick={close}>Cancelar</button><button className="crm-primary" disabled={!proof.trim()}>Confirmar mudança</button></footer>
    </form>
  </dialog>;
}
