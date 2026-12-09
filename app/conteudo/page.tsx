/* eslint-disable @next/next/no-html-link-for-pages -- Cloudflare Pages uses document navigation. */
"use client";

import { CommandButton } from "../workspace/command";
import { CaptureButton } from "../workspace/capture";
import { WorkspaceBrand, WorkspaceMobileNavigation, WorkspaceNavigation } from "../workspace/shell";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  CircleHelp,
  ChartNoAxesCombined,
  FolderOpen,
  LayoutGrid,
  Plus,
  RefreshCw,
} from "lucide-react";
import { Editorial, Blank } from "./editorial";
import { Evidence } from "./evidence";
import { Library } from "./library";
import { CreativeLibrary } from "./biblioteca/workspace";
import { CreativeGuide } from "./biblioteca/journey";
import { Planning } from "./biblioteca/planning";
import { ReadyAnalyses } from "./biblioteca/ai-panel";
import { HubForm, type Dialog } from "./forms";
import { editionFor, nameUrl, type HubData } from "./model";
import { AccentSurface } from "../workspace/accent-surface";
import "../crm/workspace.css";
import "./workspace.css";
import "./p09.css";
import { EditorialWorkspace, type EditorialCommand } from "./p09-workspace";
import { EditorialToday } from "./p09-board";
import { MeasurementForm } from "./p09-results";

const navigation = [
  { id: "hoje", title: "Hoje", icon: LayoutGrid },
  { id: "planejamento", title: "Planejamento", icon: CalendarDays },
  { id: "editorial", title: "Conteúdo", icon: FolderOpen },
  { id: "biblioteca", title: "Biblioteca Visual", icon: BookOpen },
  { id: "guia", title: "Guia passo a passo", icon: CircleHelp },
  { id: "resultados", title: "Resultados", icon: ChartNoAxesCombined },
  { id: "marca", title: "Marca e ativos", icon: BookOpen },
];
const descriptions: Record<string, string> = {
  biblioteca: "Veja vídeos, PDFs, ganchos e roteiros. Salve o que quiser usar na sua próxima pauta.",
  planejamento: "Veja as datas e o andamento dos conteúdos da equipe.",
  guia: "Aprenda a passar de uma ideia para um conteúdo pronto, com exemplos para cada etapa.",
  hoje: "Acompanhe o que vai ao ar e transforme resultados confirmados em novos briefings.",
  editorial:
    "Organize entregas, aprove as versões e prepare os links de cada publicação.",
  resultados:
    "Rastreie cada evento confirmado até sua publicação e confira a evidência de origem.",
  marca:
    "Encontre as diretrizes aprovadas e as versões de ativos autorizadas para uso.",
};
function getLocation() {
  const query = new URLSearchParams(window.location.search),
    view = query.get("vista");
  return {
    brand: query.get("marca") || "",
    view: navigation.some((n) => n.id === view) ? view! : "hoje",
    selected: query.get("id") || "",
    decision: query.get("decisao") || "",
    resume: query.get("retomar") === "1",
  };
}
export default function HubPage() {
  const [loc, setLoc] = useState({
    brand: "",
    view: "hoje",
    selected: "",
    decision: "",
    resume: false,
  });
  const [data, setData] = useState<HubData | null>(null),
    [loading, setLoading] = useState(true),
    [login, setLogin] = useState(false);
  const [status, setStatus] = useState(""),
    [error, setError] = useState(""),
    [working, setWorking] = useState(false);
  const [modal, setModal] = useState<{ dialog: Dialog; data: HubData } | null>(
    null,
  );
  const commandVersion = useRef({ brand: "", version: 0 });
  const pending = useRef<{ body: string; id: string } | null>(null);
  const request = useRef(0),
    opened = useRef("");
  const load = useCallback(async (brand: string) => {
    const seq = ++request.current;
    setLoading(true);
    try {
      const r = await fetch(
        "/api/conteudo?" + new URLSearchParams({ marca: brand }),
        { cache: "no-store" },
      );
      if (request.current !== seq) return null;
      if (r.status === 401) {
        setData(null);
        setModal(null);
        setLogin(true);
        setError("");
        return null;
      }
      if (!r.ok) {
        setData(null);
        setModal(null);
        setLogin(false);
        const error = await r.json() as { error?: string };
        throw Error(error.error || "Não foi possível carregar esta marca.");
      }
      const hub = (await r.json()) as HubData;
      if (request.current === seq) {
        setData(hub);
        commandVersion.current = { brand: hub.brand.id, version: hub.version };
        if (!brand) setLoc((current) => ({ ...current, brand: hub.brand.id }));
        setLogin(false);
        setError("");
      }
      return hub;
    } catch (error) {
      if (request.current === seq) setError((error as Error).message);
      throw error;
    } finally {
      if (request.current === seq) setLoading(false);
    }
  }, []);
  useEffect(() => {
    const sync = () => {
      setLoc(getLocation());
      setModal(null);
    };
    sync();
    document.title = "Hub de Conteúdo · EBA Growth";
    window.addEventListener("popstate", sync);
    return () => {
      window.removeEventListener("popstate", sync);
      request.current++;
    };
  }, []);
  useEffect(() => {
    const pendingLoad = window.setTimeout(() => { void load(loc.brand).catch(() => {}); }, 0);
    return () => clearTimeout(pendingLoad);
  }, [loc.brand, load]);
  useEffect(() => {
    if (
      !loc.decision ||
      !data?.brand.active || data.brand.archivedAt ||
      data.brand.id !== loc.brand ||
      opened.current === loc.decision
    )
      return;
    if (
      !data.references.some((r) => r.kind === "PICO" && r.id === loc.decision)
    )
      return;
    const pendingDialog = window.setTimeout(() => {
      opened.current = loc.decision;
      pending.current = null;
      setModal({ dialog: { type: "edition", decision: loc.decision }, data });
    }, 0);
    return () => clearTimeout(pendingDialog);
  }, [data, loc.brand, loc.decision]);
  useEffect(() => {
    if (!data || data.brand.id !== loc.brand) return;
    const anchor = window.location.hash.slice(1);
    if (!/^(edicao|asset)-\d+$/.test(anchor)) return;
    const target = document.getElementById(anchor);
    if (target instanceof HTMLDetailsElement) {
      target.open = true;
      target.scrollIntoView({ block: "start" });
    }
  }, [data, loc.brand, loc.selected]);
  useEffect(() => {
    if (!loc.resume || !data?.brand.active || data.brand.archivedAt || data.brand.id !== loc.brand) return;
    const piece = data.pieces.find(row => row.id === loc.selected && row.status === "Pauta");
    const edition = piece && editionFor(data, piece);
    if (!edition || data.archivedPieces?.includes(edition.id)) return;
    const timer = window.setTimeout(() => {
      const url = new URL(location.href);
      url.searchParams.delete("retomar");
      history.replaceState(null, "", url);
      setLoc(getLocation());
      const draft = data.drafts?.find(row => row.id === edition.id);
      setModal({ data, dialog: { type: "edition", edit: edition, draft, mode: "brief" } });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loc, data]);

  function show(dialog: Dialog) {
    if (data && !data.brand.archivedAt) {
      setStatus("");
      pending.current = null;
      const draft = dialog.type === "edition" && dialog.edit
        ? data.drafts?.find(item => item.id === dialog.edit?.id) : undefined;
      setModal({ dialog: draft ? { ...dialog, draft } as Dialog : dialog, data });
    }
  }
  function take(view: string, id: string) {
    const target = nameUrl(loc.brand, view, id);
    window.history.pushState(null, "", target);
    setLoc(getLocation());
    window.scrollTo(0, 0);
  }
  async function save(change: Record<string, unknown>, snapshot: HubData) {
    const body = JSON.stringify({
      brand: snapshot.brand.id,
      version: snapshot.version,
      change,
    });
    if (pending.current?.body !== body)
      pending.current = { body, id: crypto.randomUUID() };
    const id = pending.current.id;
    const r = await fetch("/api/conteudo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...JSON.parse(body), id }),
    });
    const info = (await r.json()) as { error?: string };
    if (!r.ok) {
      if (r.status === 409) await load(snapshot.brand.id).catch(() => {});
      throw Error(info.error || "Não foi possível confirmar a alteração.");
    }
    await load(snapshot.brand.id);
    pending.current = null;
    setStatus(
      change.kind === "activate" ? "Marca ativada." : "Alteração salva.",
    );
    if (change.kind === "edition")
      take("editorial", (change.edition as { id: string }).id || id);
    if (change.kind === "prepare") take("resultados", id);
    if (change.kind === "asset" || change.kind === "guide")
      take(
        "marca",
        ((change.asset || change.guide) as { id: string }).id || id,
      );
    if (change.kind === "results" && (change.rows as unknown[]).length === 1)
      take("resultados", String(change.correct || id));
  }
  const editorialCommand: EditorialCommand = async (change, id) => {
    const brand = modal?.data.brand.id || loc.brand;
    if (brand !== commandVersion.current.brand) throw Error("A marca selecionada mudou.");
    for (let attempt = 0; attempt < 2; attempt++) {
      const response = await fetch("/api/conteudo", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ brand, id, version: commandVersion.current.version, change }),
      });
      const info = await response.json() as { version?: number; error?: string };
      if (response.ok && typeof info.version === "number") {
        commandVersion.current.version = info.version;
        return { version: info.version };
      }
      if (!attempt && response.status === 409 && info.error?.startsWith("O Hub mudou")) {
        await load(brand);
        continue;
      }
      throw Error(info.error || "Não foi possível salvar.");
    }
    throw Error("A área editorial mudou. Tente novamente.");
  };

  function resumeDraft(id: string) {
    const draft = data?.drafts?.find(item => item.id === id);
    if (!data || !draft) return;
    const piece = data.pieces.find(item => item.id === id);
    show({ type: "edition", draft, edit: piece && editionFor(data, piece), mode: piece && piece.status !== "Pauta" ? "production" : "brief" });
  }

  function finishEditorial(id?: string) {
    setModal(null);
    if (id) {
      take("editorial", id);
      setStatus("Pauta salva.");
    }
    void load(loc.brand).catch(() => {});
  }

  const view = navigation.find((n) => n.id === loc.view)!;
  const links = navigation.map(({ id, title, icon: Icon }) => (
    <a
      key={id}
      href={nameUrl(loc.brand, id)}
      aria-current={id === view.id ? "page" : undefined}
    >
      <Icon size={17} />
      {title}
    </a>
  ));
  const hub = data?.brand.id === loc.brand ? data : null;
  const intro = !loc.selected;
  const discovery = ["guia", "editorial", "planejamento", "hoje", "biblioteca"].includes(view.id);
  const ViewIcon = view.icon;
  return (
    <div className="crm-space hub">
      <a href="#hub-content" className="skip">
        Ir ao conteúdo
      </a>
      <aside className="crm-side hub-sidebar">
        <WorkspaceBrand />
        <WorkspaceNavigation current="/conteudo" canTrash={hub?.canTrash}>{links}</WorkspaceNavigation>
      </aside>
      <main className="crm-main" id="hub-content">
        <header className="crm-bar hub-bar">
          <WorkspaceMobileNavigation current="/conteudo" canTrash={hub?.canTrash}>{links}</WorkspaceMobileNavigation>
          <CommandButton compact />
          <CaptureButton />
          <a href="/" aria-label="Observatório">
            <LayoutGrid size={15} />
            <span>Observatório</span>
          </a>
          <b>Hub de Conteúdo</b><a className="hub-mobile-entry" href="/integracoes">Integrações</a>
          {hub && (
            <label>
              Marca
              <select
                aria-label="Marca editorial"
                value={loc.brand}
                onChange={(e) =>
                  window.location.assign(nameUrl(e.target.value, loc.view))
                }
              >
                {hub.brands.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                    {b.active ? "" : " · Ativar"}
                  </option>
                ))}
              </select>
            </label>
          )}
        </header>
        <div className="crm-inner hub-inner">
          <nav className="crm-mobile-nav" aria-label="Vistas do Hub">
            {links}
          </nav>
          {intro && !((loc.view === "hoje" || loc.view === "biblioteca") && hub?.brand.active) && (
            <AccentSurface className={`crm-intro hub-intro p09-intro ${discovery ? "p09-intro-wave" : ""}`} variant={discovery ? "wave" : undefined} tone={discovery ? undefined : "quiet"}>
              <div>
                <span className="eyebrow">
                  <span className="crm-light" />{" "}
                  {hub?.brand.name || "Hub de Conteúdo"}
                </span>
                <h1><span className="p09-view-icon"><ViewIcon aria-hidden="true" /></span>{view.title}</h1>
                <p>{descriptions[view.id]}</p>
              </div>
              {hub?.brand.active && !hub.brand.archivedAt && ["hoje", "editorial", "planejamento"].includes(view.id) && (
                <button
                  className="crm-primary"
                  onClick={() => show({ type: "edition" })}
                >
                  <Plus size={17} />
                  Nova pauta
                </button>
              )}
            </AccentSurface>
          )}
          {login && (
            <section className="crm-access">
              <BookOpen size={22} />
              <div>
                <h2>Acesso da equipe</h2>
                <p>Entre para abrir o espaço editorial da marca.</p>
              </div>
              <a
                className="crm-primary"
                target="_top"
                href={
                  "/signin-with-chatgpt?return_to=" +
                  encodeURIComponent("/conteudo" + window.location.search)
                }
              >
                Entrar no Hub <ArrowUpRight size={15} />
              </a>
            </section>
          )}
          {error && (
            <div className="crm-error" role="alert">
              {error}{" "}
              <button onClick={() => load(loc.brand).catch(() => {})}>
                Tentar novamente
              </button>
            </div>
          )}
          {!hub && loading && <p role="status">Carregando o Hub…</p>}
          {hub?.brand.archivedAt && <p className="hub-alert" role="status">Cliente na Lixeira · espaço editorial somente para leitura.</p>}
          {hub && !hub.brand.active && (
            <Blank title="Ative o espaço editorial desta marca">
              <span>
                Use o espaço da conta para manter versões, ativos e resultados
                vinculados ao cliente.
              </span>
              <button
                className="crm-primary"
                disabled={working || !!hub.brand.archivedAt}
                onClick={async () => {
                  setWorking(true);
                  try {
                    await save({ kind: "activate" }, hub);
                  } catch (e) {
                    setError((e as Error).message);
                  } finally {
                    setWorking(false);
                  }
                }}
              >
                Ativar marca
              </button>
            </Blank>
          )}
          {hub?.brand.active && (
            <>
              {loc.view === "hoje" && !hub.brand.archivedAt && <>
                <EditorialToday data={hub} open={show} resume={resumeDraft} /><ReadyAnalyses brand={hub.brand.id}/>
              </>}
              {loc.view === "guia" && !hub.brand.archivedAt && <CreativeGuide hub={hub} open={show} saveProgress={async done => { await editorialCommand({ kind: "editorialGuide", done }, crypto.randomUUID()); }} />}
              {loc.view === "planejamento" && <Planning key={hub.brand.id} hub={hub} open={show} resume={resumeDraft} />}
              {loc.view === "biblioteca" && <CreativeLibrary key={hub.brand.id} hub={hub} initial={loc.selected} open={show}/>}
              {loc.view === "editorial" && (
                <Editorial data={hub} selected={loc.selected} open={show} resume={resumeDraft} />
              )}
              {loc.view === "resultados" && (
                <Evidence data={hub} selected={loc.selected} open={show} />
              )}
              {loc.view === "marca" && (
                <Library data={hub} selected={loc.selected} open={show} />
              )}
            </>
          )}
          {modal?.dialog.type === "edition" && !hub?.brand.archivedAt && (
            <EditorialWorkspace data={modal.data} dialog={modal.dialog} command={editorialCommand}
              close={() => finishEditorial()} complete={finishEditorial} />
          )}
          {modal?.dialog.type === "measurement" && !hub?.brand.archivedAt && (
            <MeasurementForm publication={modal.dialog.pub} save={async (fields, id) => {
              await editorialCommand({ kind: "editorialMeasurement", publication: modal.dialog.type === "measurement" ? modal.dialog.pub.id : "", ...fields }, id);
              finishEditorial();
              setStatus("Medição registrada.");
            }} close={() => setModal(null)} />
          )}
          {modal && modal.dialog.type !== "edition" && modal.dialog.type !== "measurement" && !hub?.brand.archivedAt && (
            <HubForm
              data={modal.data}
              dialog={modal.dialog}
              close={() => setModal(null)}
              save={(change) => save(change, modal.data)}
            />
          )}
          {status && (
            <div className="crm-toast" role="status">
              <button
                onClick={() => setStatus("")}
                aria-label="Dispensar aviso"
              >
                {status}
              </button>
            </div>
          )}
        </div>
        <footer className="crm-foot">
          EBA Growth <ArrowUpRight size={12} /> Hub de Conteúdo{" "}
          <button
            className="link-action hub-refresh"
            onClick={() => load(loc.brand).catch(() => {})}
            disabled={loading}
          >
            <RefreshCw size={13} /> Atualizar
          </button>
        </footer>
      </main>
    </div>
  );
}
