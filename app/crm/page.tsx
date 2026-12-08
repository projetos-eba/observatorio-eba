"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, ArrowUpRight, BriefcaseBusiness, Plus, Search, UsersRound } from "lucide-react";
import { OpportunityWizard, type CommercialMenu } from "./p06-wizard";
import { CommercialReport, CommercialToday, TemplatesPanel } from "./p06-report";
import { criteria } from "./p06-model";
import { FormHeading, useWorkspaceDialog } from "../workspace/form-patterns";
import { Layers3 } from "lucide-react";
import { RangeFilter, type RangeValue } from "../workspace/range";
import { useRecordOpened } from "../workspace/record-actions";
import { AccentSurface } from "../workspace/accent-surface";
import { WorkspaceShell } from "../workspace/shell";
import { CrmForm, type FormKind } from "./forms";
import { Detail } from "./detail";
import { Pipeline, Queue, amount, dealName, matches, queueGroup, memberName } from "./views";
import { CompletedSales, JourneyBoard } from "./journey";
import { type Deal, type DealStage, type State, stages, today } from "./model";
import { Reactivation } from "./reactivation";
import "./workspace.css";
import "../workspace/operation.css";
import "./funnel.css";
import "./journey.css";
import "./p06.css";

const views = { hoje: "Hoje", jornada: "Jornada", funil: "Funil e conversões", metas: "Templates e critérios" };
type View = keyof typeof views;
type JourneySection = "kanban" | "concluidas";
const emptyJourneyFilters = { origem: "", responsavel: "", proximo: "" };
type JourneyFilters = typeof emptyJourneyFilters;
type MoveRequest = { deal: Deal; stage: DealStage; requestId: string; proof: string };
type MoveIssue = { message: string; retry?: MoveRequest };
const queueGroups = ["Vencidos", "Hoje", "Sem próximo passo"];
function route() {
  const q = new URLSearchParams(location.search),
    v = q.get("vista") || "hoje";
  return {
    view: (v === "contas" ? "jornada" : Object.hasOwn(views, v) ? v : "hoje") as View,
    journeySection: (v === "contas" || q.get("secao") === "concluidas" ? "concluidas" : "kanban") as JourneySection,
    journeyFilters: {
      origem: q.get("origem") || "",
      responsavel: q.get("responsavel") || "",
      proximo: ["missing", "defined"].includes(q.get("proximo") || "") ? q.get("proximo")! : "",
    },
    deal: q.get("ficha") || "",
    event: q.get("evento") || "",
    stage: stages.find((item) => item === q.get("etapa")) || "",
    query: q.get("busca") || "",
    action: q.get("acao"),
    draft: q.get("rascunho") || "",
  };
}
export default function CrmPage() {
  const [s, setState] = useState<State | null>(null),
    [error, setError] = useState(""),
    [auth, setAuth] = useState(false);
  const [view, setView] = useState<View>("hoje"),
    [selected, select] = useState(""),
    [eventId, setEventId] = useState(""),
    [form, setForm] = useState<FormKind | null>(null);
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
  const [queueFilter, setQueueFilter] = useState("");
  const [origin, setOrigin] = useState("");
  const [monthlyFilter, setMonthlyFilter] = useState<RangeValue | null>(null);
  const [owner, setOwner] = useState("");
  const [nextFilter, setNextFilter] = useState("");
  const [journeySection, setJourneySection] = useState<JourneySection>("kanban");
  const [journeyFilters, setJourneyFilters] = useState(emptyJourneyFilters);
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
      setJourneySection(next.journeySection);
      setJourneyFilters(next.journeyFilters);
      select(next.deal);
      setEventId(next.event);
      setStage(next.stage);
      setQuery(next.query);
      if (next.query) setMine(false);
      setWizard(next.action === "nova" ? next.draft : null);
      setForm(next.action === "retorno" && next.deal ? "return" : null);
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
  function change(v: View, id = "", replace = false, filter = stage, activity = "", section = journeySection) {
    const url = new URL(location.href);
    url.search = "";
    if (url.hash) url.hash = "";
    if (v !== "hoje") url.searchParams.set("vista", v);
    if (id) url.searchParams.set("ficha", id);
    if (id && activity) url.searchParams.set("evento", activity);
    if (v === "funil" && filter) url.searchParams.set("etapa", filter);
    if (v === "jornada") {
      if (section === "concluidas") url.searchParams.set("secao", section);
      for (const [key, value] of Object.entries(journeyFilters)) {
        if (value) url.searchParams.set(key, value);
      }
    }
    if (query) url.searchParams.set("busca", query);
    window.history[replace ? "replaceState" : "pushState"](null, "", url);
    setView(v);
    setJourneySection(section);
    setStage(v === "funil" ? filter : "");
    select(id);
    setEventId(activity);
    setForm(null);
    setWizard(null);
  }
  function updateSearch(value: string) {
    setQuery(value);
    const url = new URL(location.href);
    if (value) url.searchParams.set("busca", value);
    else url.searchParams.delete("busca");
    window.history.replaceState(null, "", url);
  }
  function updateJourney(filters: JourneyFilters) {
    setJourneyFilters(filters);
    const url = new URL(location.href);
    for (const [key, value] of Object.entries(filters)) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    window.history.replaceState(null, "", url);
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
  const schedule = (d: Deal) => { open(d); setForm("schedule"); };
  const active = s?.deals.find((d) => d.id === selected);
  useRecordOpened(active && !active.archivedAt ? {kind:"deal",id:active.id,scope:""} : undefined);
  const day = today();
  const operationalDeals = (s?.deals || []).filter((deal) => !deal.archivedAt);
  const openDeals = operationalDeals.filter((d) => d.status === "Aberto");
  const owned = openDeals.filter((d) => !mine || d.owner === s?.me);
  const searched = operationalDeals.filter((d) => matches(s!, d, query));
  const origins = [...new Set(["Ex-cliente", ...(s?.deals || []).map((d) => d.source).filter(Boolean)])].sort();
  const originMatches = (d: Deal) => !origin || d.source === origin;
  const commercial = openDeals;
  const maximumMonthly = operationalDeals.reduce((max, deal) => Math.max(max, deal.monthly ?? 0), 0);
  const funnelList = searched.filter((d) =>
    (!monthlyFilter || (d.monthly !== null && d.monthly >= monthlyFilter[0] && d.monthly <= monthlyFilter[1])) &&
    originMatches(d) && (status === "Todos" || status === d.status) &&
    (!stage || stage === d.stage) && (!owner || d.owner === owner) &&
    (!nextFilter || (nextFilter === "missing" ? !d.next || !d.due : !!d.next && !!d.due)));
  const journeyList = searched.filter((deal) => deal.status === "Aberto" &&
    (!journeyFilters.origem || deal.source === journeyFilters.origem) &&
    (!journeyFilters.responsavel || deal.owner === journeyFilters.responsavel) &&
    (!journeyFilters.proximo || (queueGroup(deal, day) === "Sem próximo passo") === (journeyFilters.proximo === "missing")));
  const journeyOrigin = origins.includes(journeyFilters.origem) || !journeyFilters.origem;
  const journeyOwner = s?.members.some(({ id }) => id === journeyFilters.responsavel) || !journeyFilters.responsavel;
  const stageAmounts = stages.map((name) => ({ name, count: commercial.filter((d) => d.stage === name).length }));
  const scale = Math.max(1, ...stageAmounts.map((item) => item.count));
  function funnel(filter = "") {
    setStatus("Aberto");
    change("funil", "", false, filter);
  }
  function openWizard(id = "") {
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
    void loadMenu();
  }
  const subsections = Object.entries(views).map(([id,label]) =>
    <a key={id} href={id === "hoje" ? "/crm" : "/crm?vista=" + id} aria-current={view === id ? "page" : undefined}>
      {id === "hoje" ? "Fila de retornos" : label}
    </a>
  );
  return (
    <WorkspaceShell current="/crm" subsections={subsections} name={s?.members.find((member) => member.id === s.me)?.name}>
          <AccentSurface variant="wave" className="crm-intro operation-crm-intro p06-hero">
            <div><p className="eyebrow">CRM comercial</p><h1>{view === "hoje" ? "Hoje — Rotina comercial" : view === "jornada" ? "Jornada comercial" : view === "funil" ? "Funil e saúde das conversões" : "Templates e critérios"}</h1>
            <p>{view === "hoje" ? "Suas prioridades, agenda e próximos passos." : view === "jornada" ? "Acompanhe suas oportunidades e os critérios de avanço." : view === "funil" ? "Acompanhe a conversão pelo histórico de cada etapa." : "Gerencie os modelos comerciais e as metas do período."}</p></div>
            {s && <button className="crm-primary" onClick={() => openWizard()}><Plus size={18} /> Nova oportunidade</button>}
          </AccentSurface>
          <nav aria-label="Vistas comerciais" className="operation-crm-tabs">
            {(Object.keys(views) as View[]).map((v) => <button key={v} type="button"
              aria-current={view === v ? "page" : undefined}
              onClick={() => v === "funil" ? funnel(stage) : change(v, "", false, stage, "", view === "jornada" ? journeySection : "kanban")}>{views[v]}</button>)}
          </nav>
          {auth ? (
            <section className="crm-access" aria-labelledby="crm-access-title">
              <BriefcaseBusiness size={22} />
              <div>
                <h2 id="crm-access-title">Acesso da equipe</h2>
                <p>
                  Entre com a conta convidada para consultar as oportunidades da
                  EBA.
                </p>
              </div>
              <a
                className="crm-primary"
                target="_top"
                href={
                  "/signin-with-chatgpt?return_to=" +
                  encodeURIComponent("/crm" + location.search)
                }
              >
                Entrar no CRM <ArrowUpRight size={15} />
              </a>
            </section>
          ) : (
            error && (
              <div className="crm-error" role="alert">
                {error}{" "}
                <button onClick={() => load().catch(() => {})}>
                  Tentar novamente
                </button>
              </div>
            )
          )}
          {!s && !error && <p role="status">Carregando a equipe…</p>}
          {s && (
            <>
              {menuError && <p role="alert">{menuError} <button className="crm-secondary" onClick={() => void loadMenu()}>Tentar novamente</button></p>}
              {view !== "metas" && !!menu?.drafts.length && <details className="p06-panel p06-disclosure p06-drafts" open>
                <summary>Oportunidades incompletas ({menu.drafts.length})</summary>
                <ul className="p06-evidence">{menu.drafts.map((draft) => <li key={draft.id}><span><b>{draft.title || "Oportunidade sem título"}</b><small>Etapa {draft.step + 1} de 4</small></span>
                  <button type="button" className="crm-secondary" onClick={() => openWizard(draft.id)}>Continuar preenchimento <ArrowRight size={15} /></button></li>)}</ul>
              </details>}
              {view === "hoje" && <CommercialToday state={s} deals={owned} open={open} settings={(next) => next === "funil" ? funnel() : change(next)} />}
              {(view === "funil" || view === "metas") && <CommercialReport state={s} settings={view === "metas"}
                revision={s.deals.map(({ id, revision }) => id + ":" + revision).join(",")} open={(id, event) => change(view, id, false, stage, event)} />}
              {view === "metas" && <TemplatesPanel menu={menu} refresh={() => void loadMenu()} />}
              {view === "funil" && <div className="funnel-origin">
                <label>Origem <select value={origin} onChange={(e) => setOrigin(e.target.value)}>
                  <option value="">Todas</option>{origins.map((item) => <option key={item}>{item}</option>)}
                </select></label>
                <button className="crm-secondary hub-filter-chip" type="button" aria-pressed={origin === "Ex-cliente"} onClick={() => setOrigin(origin === "Ex-cliente" ? "" : "Ex-cliente")}>
                  <UsersRound size={16} /> Ex-cliente
                </button>
                <label className="funnel-status">Situação <select value={status} onChange={(e) => setStatus(e.target.value)}>
                  {["Aberto", "Ganho", "Perdido", "Todos"].map((v) => <option key={v}>{v}</option>)}
                </select></label>
              </div>}
              {view === "funil" && <a className="operation-action funnel-jump" href="#crm-results">Ver próximos passos <ArrowRight size={15} /></a>}
              {view === "hoje" && <AccentSurface tone="quiet" className="operation-commercial" aria-label="Oportunidades abertas">
                <div className="operation-revenue">
                  <h2 className="eyebrow">Receita recorrente em aberto</h2>
                  <strong>{amount(commercial, "monthly").replace(/,00$/, "")}{commercial.some((d) => d.monthly !== null) || !commercial.length ? <small>/mês</small> : null}</strong>
                  <p>{amount(commercial, "once").replace(/,00$/, "")} em projetos pontuais</p>
                </div>
                <div className="operation-funnel">
                  <header><h2 className="eyebrow">Oportunidades por etapa</h2>
                    <button className="operation-action" onClick={() => funnel()}>Abrir funil <ArrowRight size={17} /></button>
                  </header>
                  {stageAmounts.map(({ name, count }, index) => <button className="operation-stage" key={name} type="button"
                    onClick={() => funnel(name)} aria-label={name + ", " + count + " oportunidades"}>
                    <span>{name}</span><span className="operation-stage-track"><i style={{ width: count * 100 / scale + "%", opacity: 1 - 0.16 * index }} /></span><b>{count}</b>
                  </button>)}
                </div>
              </AccentSurface>}
              {view !== "metas" && <section id="crm-results" tabIndex={-1}>
              {view === "hoje" && <h2 className="operation-queue-title">Fila de retornos</h2>}
              {view === "funil" && <div className="funnel-list-head">
                <h2 className="operation-queue-title">{stage === "Proposta" && status === "Aberto" ? "Propostas em aberto" :
                  stage ? "Oportunidades em " + stage : status === "Aberto" ? "Oportunidades em aberto" : "Oportunidades"}
                  <span>{funnelList.length}</span></h2>
                <div className="funnel-list-filters">
                  <select aria-label="Filtrar próximo passo" value={nextFilter} onChange={(e) => setNextFilter(e.target.value)}>
                    <option value="">Próximo passo</option><option value="missing">Sem próximo passo</option><option value="defined">Com retorno definido</option>
                  </select>
                  <select aria-label="Filtrar responsável" value={owner} onChange={(e) => setOwner(e.target.value)}>
                    <option value="">Responsável</option>{s.members.map((m) => <option key={m.id} value={m.id}>{memberName(s, m.id)}</option>)}
                  </select>
                </div>
              </div>}
              {view === "funil" && maximumMonthly > 0 && <RangeFilter high={Math.max(maximumMonthly, monthlyFilter?.[1] ?? 0)} value={monthlyFilter} change={setMonthlyFilter} />}
              {view === "hoje" && <div className="crm-tools operation-tools">
                <label className="hub-switch"><input type="checkbox" role="switch" checked={mine} onChange={(event) => setMine(event.target.checked)} />Só minha fila</label>
                <label className="crm-search"><Search size={17} aria-hidden="true" />
                  <input aria-label="Buscar no CRM" type="search" placeholder="Buscar oportunidade" value={query} onChange={(e) => updateSearch(e.target.value)} />
                </label>
                <div className="operation-queue-filters" role="group" aria-label="Prazo do retorno">
                  {queueGroups.map((group) => <button className="crm-secondary hub-filter-chip" key={group} type="button" aria-label={"Filtrar: " + group}
                    aria-pressed={queueFilter === group} onClick={() => setQueueFilter(queueFilter === group ? "" : group)}>{group}</button>)}
                </div>
              </div>}
              {view === "hoje" ? (
                <Queue
                  state={s}
                  list={owned.filter(
                    (d) =>
                      matches(s, d, query) &&
                      (!queueFilter || queueGroup(d, day) === queueFilter),
                  )}
                  open={open}
                  filtered={!!query || !!queueFilter}
                  follow={(d) => {
                    open(d);
                    setForm("return");
                  }}
                />
              ) : view === "funil" ? (
                <Pipeline
                  state={s}
                  list={funnelList}
                  open={open}
                  showStage={!stage}
                  schedule={schedule}
                />
              ) : (
                <div className="journey">
                  <header className="journey-heading">
                    <h2>{journeySection === "kanban" ? "Jornada comercial" : "Vendas concluídas"}</h2>
                    <div className="crm-switch" role="group" aria-label="Visualização da jornada">
                      <button type="button" aria-pressed={journeySection === "kanban"}
                        onClick={() => change("jornada", "", false, "", "", "kanban")}>Kanban</button>
                      <button type="button" aria-pressed={journeySection === "concluidas"}
                        onClick={() => change("jornada", "", false, "", "", "concluidas")}>Vendas concluídas</button>
                    </div>
                  </header>
                  {moveIssue && <div className="crm-error journey-issue" role="alert">
                    <span>{moveIssue.message}</span>
                    {moveIssue.retry && <button className="crm-secondary" type="button"
                      onClick={() => { if (moveIssue.retry) void sendMove(moveIssue.retry); }}>Tentar movimentação novamente</button>}
                  </div>}
                  {journeySection === "kanban" ? <>
                    <div className="journey-filters">
                      <label>Origem <select value={journeyFilters.origem}
                        onChange={(event) => updateJourney({ ...journeyFilters, origem: event.target.value })}>
                        <option value="">Todas</option>
                        {!journeyOrigin && <option value={journeyFilters.origem}>Origem indisponível</option>}
                        {origins.map((origin) => <option key={origin}>{origin}</option>)}
                      </select></label>
                      <label>Responsável <select value={journeyFilters.responsavel}
                        onChange={(event) => updateJourney({ ...journeyFilters, responsavel: event.target.value })}>
                        <option value="">Todos</option>
                        {!journeyOwner && <option value={journeyFilters.responsavel}>Responsável indisponível</option>}
                        {s.members.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                      </select></label>
                      <label>Próximo passo <select value={journeyFilters.proximo}
                        onChange={(event) => updateJourney({ ...journeyFilters, proximo: event.target.value })}>
                        <option value="">Todos</option>
                        <option value="missing">Sem próximo passo</option>
                        <option value="defined">Com retorno definido</option>
                      </select></label>
                      {Object.values(journeyFilters).some(Boolean) && <button className="operation-action" type="button"
                        onClick={() => updateJourney(emptyJourneyFilters)}>Limpar filtros</button>}
                    </div>
                    <JourneyBoard state={s} list={journeyList} open={open} schedule={schedule} move={moveDeal} moving={moving} />
                  </> : <CompletedSales state={s} list={searched.filter((deal) => deal.status !== "Aberto")} open={open} />}
                </div>
              )}
              </section>}
              {view === "funil" && <Reactivation revision={s.deals.map((deal) => deal.id + ":" + deal.revision).join(",")} open={(id, event) => change("funil", id, false, stage, event)} />}
              {selected && !active && (
                <p role="alert">
                  Oportunidade não encontrada.{" "}
                  <button onClick={() => change(view)}>Voltar à lista</button>
                </p>
              )}
              {active && (
                <Detail
                  refresh={load}
                  d={active}
                  s={s}
                  close={() => change(view, "", true)}
                  action={setForm}
                  event={eventId}
                />
              )}
              {requestedMove && <StageMove request={requestedMove} state={s} close={() => { requestedMove.resolve(false); setRequestedMove(undefined); }} confirm={(proof) => {
                const request = { deal: requestedMove.deal, stage: requestedMove.stage, proof, requestId: crypto.randomUUID() };
                moveReceipts.current.set(request.deal.id, request);
                setRequestedMove(undefined);
                void sendMove(request).then(requestedMove.resolve);
              }} />}
              {wizard !== null && <OpportunityWizard key={wizard || "new"} state={s} menu={menu} resume={wizard || undefined} close={closeForm} saved={async (id) => {
                change(view, id, true);
                await Promise.all([load(), loadMenu()]);
                setMessage("Oportunidade registrada.");
              }} />}
              {form && active && !active.archivedAt && (
                <CrmForm
                  key={form + selected}
                  action={form}
                  deal={active}
                  state={s}
                  close={closeForm}
                  refresh={load}
                  saved={async (id) => {
                    await load();
                    change(view, id, true);
                    setMessage("Alterações salvas.");
                  }}
                />
              )}
            </>
          )}
      <div aria-live="polite" className={message ? "crm-toast" : "sr-only"}>{message}</div>
    </WorkspaceShell>
  );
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
      <div className="p06-panel p06-stack"><p>{criteria[request.stage]}</p>
        <label>{skip ? "Evidência e motivo para pular etapas" : "Evidência da etapa"} <textarea rows={4} required maxLength={800} value={proof} onChange={(event) => setProof(event.target.value)} /></label>
      </div>
      <footer><button className="crm-secondary" type="button" onClick={close}>Cancelar</button><button className="crm-primary" disabled={!proof.trim()}>Confirmar mudança</button></footer>
    </form>
  </dialog>;
}
