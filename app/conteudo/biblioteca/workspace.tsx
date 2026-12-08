"use client";

import { ContextPanel } from "../../projetos/context-panel";
import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Bookmark,
  CircleHelp,
  Clapperboard,
  Play,
  Sparkles,
} from "lucide-react";
import { ArchiveAction } from "../../lixeira/archive-action";
import { AccentSurface } from "../../workspace/accent-surface";
import { DeleteButton } from "@/components/ui/delete-button";
import {
  Catalog,
  defaultFilters,
  MaterialPreview,
  materialExcerpt,
} from "./catalog";
import { useSavedMaterials } from "./board";
import { RecordActions, useRecordOpened } from "../../workspace/record-actions";
import { RecordFocusButton } from "../../workspace/record-focus";
import { SavedMaterialButton } from "./saved-material-button";
import { AiPanel } from "./ai-panel";
import { path, useData, type List, type Detail } from "./client";
import { Recording, StartScript } from "./recording";
import { LegacyProgress } from "./legacy-progress";
import { MaterialForm } from "./material-form";
import { KnowledgeDetail } from "./knowledge-detail";
import { reviewLabels } from "./knowledge-contract";
import { json, mediaUrl, timeLabel, type EditorialSeed, type Summary } from "./model";
import { activePieces, editionFor, latest, nameUrl, type HubData } from "../model";
import type { Dialog } from "../forms";
import "./workspace.css";
import "./visual.css";
function SocialPreview({ url }: { url: string }) {
  const [enabled, enable] = useState(false);
  if (!url) return null;
  const u = new URL(url),
    host = u.hostname.replace(/^www\./, "");
  let embed = "";
  if (["youtube.com", "m.youtube.com", "youtu.be"].includes(host)) {
    const id =
      host === "youtu.be"
        ? u.pathname.slice(1)
        : u.searchParams.get("v") || u.pathname.split("/")[2] || "";
    if (/^[A-Za-z0-9_-]{11}$/.test(id))
      embed = "https://www.youtube-nocookie.com/embed/" + id;
  } else if (host === "instagram.com") {
    const match = /^\/(reel|p|tv)\/([A-Za-z0-9_-]+)\/?$/.exec(u.pathname);
    if (match)
      embed =
        "https://www.instagram.com/" + match[1] + "/" + match[2] + "/embed/";
  }
  if (!embed) return null;
  return enabled ? (
    <iframe
      title="Prévia da publicação original"
      src={embed}
      allowFullScreen
      referrerPolicy="strict-origin-when-cross-origin"
      className="bc-embed"
    />
  ) : (
    <button className="crm-secondary" onClick={() => enable(true)}>
      Mostrar prévia da plataforma
    </button>
  );
}
function readable(t: string) {
  return t.replace(/\*\*(.+?)\*\*/g, "$1");
}
function Body({
  text,
  go,
}: {
  text: string;
  go: (id: string, anchor?: string) => void;
}) {
  const pattern = /\[([^\]\n]+)\]\(([^)\n]+)\)/g;
  const parts = [];
  let last = 0;
  for (const m of text.matchAll(pattern)) {
    parts.push(readable(text.slice(last, m.index)));
    const target = m[2];
    if (target.startsWith("material:")) {
      const [id, anchor] = target.slice(9).split("#");
      parts.push(
        <button
          key={m.index}
          type="button"
          className="link-action"
          onClick={() => go(id, anchor)}
        >
          {readable(m[1])}
        </button>,
      );
    } else if (target.startsWith("#"))
      parts.push(
        <a key={m.index} href={"#bc-" + target.slice(1)}>
          {readable(m[1])}
        </a>,
      );
    else if (target.startsWith("https://"))
      parts.push(
        <a key={m.index} href={target} target="_blank" rel="noreferrer">
          {readable(m[1])}
        </a>,
      );
    else parts.push(readable(m[1]));
    last = m.index + m[0].length;
  }
  parts.push(readable(text.slice(last)));
  return <div className="bc-text">{parts}</div>;
}
const safeTime = (value: number | undefined, duration: number) =>
  value !== undefined && Number.isFinite(value)
    ? Math.max(0, Math.min(value, Number.isFinite(duration) ? duration : value))
    : undefined;
const capturing = (d: Detail) =>
  d.capture === "queued" || d.capture === "preparing";
type Focus = {
  id: string;
  version?: number;
  second?: number;
  page?: number;
  anchor?: string;
};
export function CreativeLibrary({
  hub,
  initial,
  open,
}: {
  hub: HubData;
  initial: string;
  open: (d: Dialog) => void;
}) {
  const brand = hub.brand.id;
  const [filters, changeFilters] = useState(() => ({
    ...defaultFilters,
    kind: new URLSearchParams(window.location.search).get("tipo") || "",
    topic: new URLSearchParams(window.location.search).get("tema") || "",
  }));
  const [tick, refresh] = useState(0);
  const { refs, toggle } = useSavedMaterials(hub);
  const brandArchived = !!hub.brand.archivedAt;
  const savedStates = useData<{ archived: string[] }>(refs.length
    ? path(brand) + "&" + new URLSearchParams(refs.map((ref) => ["selecionado", ref.id]))
    : "", tick);
  const staleRefs = new Set(savedStates.data?.archived || []);
  const [message, setMessage] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const [selectionOpen, setSelectionOpen] = useState(false);
  const guide = nameUrl(brand, "guia");
  function update(next: Partial<typeof defaultFilters>) {
    changeFilters((old) => ({ ...old, page: 1, ...next }));
    if (next.page)
      document
        .getElementById("catalog-start")
        ?.scrollIntoView({ block: "start" });
  }
  function locationFocus(defaultId = ""): Focus {
    const q = new URLSearchParams(window.location.search);
    return {
      id: q.get("id") || defaultId,
      version: Number(q.get("versao")) || undefined,
      second: q.has("segundo") ? Number(q.get("segundo")) : undefined,
      page: Number(q.get("pagina")) || undefined,
      anchor: q.get("trecho") || undefined,
    };
  }
  const [focus, setFocus] = useState<Focus>(() => locationFocus(initial));
  const positions = useRef(new Map<string, number>());
  const [mode, setMode] = useState<"view" | "add" | "edit">(() =>
      new URLSearchParams(window.location.search).has("ativo") ? "add" : "view",
    ),
    [target, setTarget] = useState(""),
    [combining, combine] = useState(false),
    [asset, setAsset] = useState(
      () => new URLSearchParams(window.location.search).get("ativo") || "",
    );
  useEffect(() => {
    const back = () => {
      setFocus(locationFocus());
      setMode("view");
      setSelectionOpen(false);
      combine(false);
    };
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);
  const player = useRef<HTMLVideoElement>(null);
  const result = useRef<HTMLElement>(null);
  const selection = useRef<HTMLElement>(null);
  const form = useRef<HTMLDivElement>(null);
  const list = useData<List>(
    focus.id
      ? ""
      : path(brand, {
          q: filters.term,
          tipo: filters.kind,
          tema: filters.topic,
          perfil: filters.profile,
          pagina: String(filters.page),
          ordem: filters.order,
        }),
    tick,
  );
  const detail = useData<Detail>(
    focus.id
      ? path(brand, {
          id: focus.id,
          ...(focus.version ? { versao: String(focus.version) } : {}),
        })
      : "",
    tick,
    mode === "view" && !focus.version ? capturing : undefined,
  );
  const item = detail.data?.item;
  const pendingReview = item?.knowledge?.status === "pending_review";
  async function approve(id: string, version: number) {
    setReviewing(true);
    setMessage("");
    try {
      await json(path(brand), { action: "revisar-muse", id, version });
      refresh((n) => n + 1);
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setReviewing(false);
    }
  }
  function visit(
    id: string,
    version?: number,
    second?: number,
    p?: number,
    anchor?: string,
  ) {
    if (anchor?.startsWith("t=")) {
      second = Number(anchor.slice(2)) || 0;
      anchor = undefined;
    }
    if (anchor?.startsWith("pdf-")) p = Number(anchor.slice(4)) || p;
    const q = new URLSearchParams({ marca: brand, vista: "biblioteca" });
    if (filters.kind) q.set("tipo", filters.kind);
    if (filters.topic) q.set("tema", filters.topic);
    if (id) q.set("id", id);
    if (version) q.set("versao", String(version));
    if (second !== undefined) q.set("segundo", String(second));
    if (p) q.set("pagina", String(p));
    if (anchor) q.set("trecho", anchor);
    const link = "/conteudo?" + q;
    if (window.location.pathname + window.location.search !== link)
      window.history.pushState(null, "", link);
    if (id !== focus.id) setFocusedId("");
    setFocus({ id, version, second, page: p, anchor });
    setMode("view");
    combine(false);
    setSelectionOpen(false);
    if (id === focus.id && player.current && second !== undefined)
      player.current.currentTime =
        safeTime(second, player.current.duration) ?? 0;
  }
  useEffect(() => {
    if (!item) return;
    if (focus.anchor) {
      const section = document.getElementById("bc-" + focus.anchor);
      if (section) {
        const group = section.closest("details");
        if (group) group.open = true;
        section.scrollIntoView({ block: "start" });
      }
    }
  }, [focus.anchor, item]);
  const focusId = focus.id;
  const previousId = useRef(focusId);
  useEffect(() => {
    if (previousId.current === focusId) return;
    previousId.current = focusId;
    const panel = focusId
      ? result.current
      : document.getElementById("catalog-start");
    panel?.focus({ preventScroll: true });
    panel?.scrollIntoView({ block: "start" });
  }, [focusId]);
  useEffect(() => {
    if (mode === "add" || mode === "edit") {
      form.current?.scrollIntoView({ block: "start" });
      form.current
        ?.querySelector<HTMLElement>("input")
        ?.focus({ preventScroll: true });
    }
  }, [mode]);
  function choose(x: Summary) {
    setMessage(
      toggle(x) ? "" : "O navegador bloqueou o armazenamento da seleção.",
    );
  }
  useEffect(() => {
    if (!selectionOpen) return;
    selection.current?.scrollIntoView({ block: "start" });
    selection.current?.focus({ preventScroll: true });
  }, [selectionOpen]);
  function showSelection() {
    setSelectionOpen(true);
    if (selectionOpen) selection.current?.scrollIntoView({ block: "start" });
  }
  function apply(seed: EditorialSeed) {
    if (brandArchived || seed.refs.some((ref) => staleRefs.has(ref.id))) return;
    const p = activePieces(hub).find((p) => p.id === target);
    open({ type: "edition", edit: p ? editionFor(hub, p) : undefined, seed });
  }
  function saved(id: string) {
    setFocusedId("");
    refresh((n) => n + 1);
    visit(id);
  }
  const selected = refs.some((x) => x.id === item?.id);
  const examples =
    detail.data?.related.filter(
      (x) => x.kind === "Vídeo" || x.kind === "PDF",
    ) || [];
  const materialReadOnly = brandArchived || !!detail.data?.archived;
  const [focusedId,setFocusedId] = useState("");
  const reading = !!item && mode==="view" && focusedId===item.id;
  useRecordOpened(item && !materialReadOnly ? {kind:"material",id:item.id,scope:brand} : undefined);
  const example =
    examples.find((x) => item?.related.includes(x.id)) || examples[0];
  return (
    <div className="bc" data-detail={Boolean(focus.id)} data-focus-record data-record-focus={reading || undefined}>
      {message && <p role="alert">{message}</p>}
      {focus.id && (
        <div className="bc-detail-nav">
          <button className="crm-secondary" onClick={() => visit("")}>
            <ArrowLeft size={18} /> Voltar aos materiais
          </button>
          <a className="crm-secondary" href={guide}>
            <CircleHelp size={18} /> Guia passo a passo
          </a>
          {!!refs.length && (
            <button className="crm-secondary" onClick={showSelection}>
              <Bookmark size={17} /> Minha pauta ({refs.length})
            </button>
          )}
        </div>
      )}
      {!brandArchived && selectionOpen && refs.length > 0 && (
        <section
          id="bc-selection"
          ref={selection}
          tabIndex={-1}
          className="bc-selection hub-panel"
        >
          <div className="bc-catalog-bar">
            <h2>
              <Bookmark size={22} /> Minha pauta
            </h2>
            <button
              className="crm-secondary"
              onClick={() => setSelectionOpen(false)}
            >
              Fechar seleção
            </button>
          </div>
          <p>
            Escolha onde usar os materiais salvos. Você pode reunir até cinco
            referências.
          </p>
          <ul className="bc-saved-list">
            {refs.map((x) => (
              <li key={x.id}>
                <button
                  className="link-action"
                  onClick={() => visit(x.id, x.version)}
                >
                  {x.title}{staleRefs.has(x.id) && " · Na Lixeira"}
                </button>
                <DeleteButton
                  label={"Retirar da pauta: " + x.title}
                  onClick={() => choose(x)}
                />
              </li>
            ))}
          </ul>
          <label>
            Onde quer usar os materiais?
            <select value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="">Criar uma nova pauta</option>
              {activePieces(hub).map((p) => (
                <option key={p.id} value={p.id}>
                  {editionFor(hub, p)?.title}
                </option>
              ))}
            </select>
          </label>
          <div className="bc-actions">
            <button className="crm-primary" disabled={staleRefs.size > 0 || !savedStates.data} onClick={() => apply({ refs })}>
              {target
                ? "Adicionar à pauta escolhida"
                : "Criar pauta com materiais"}
            </button>
            <button
              className="crm-secondary"
              disabled={staleRefs.size > 0 || !savedStates.data}
              aria-expanded={combining}
              onClick={() => combine(!combining)}
            >
              <Sparkles size={17} /> Combinar com IA
            </button>
          </div>
          {combining && !staleRefs.size && savedStates.data && (
            <AiPanel
              brand={brand}
              refs={refs}
              operation="combinar"
              apply={apply}
              visit={visit}
            />
          )}
        </section>
      )}
      {!brandArchived && mode === "add" && (
        <div ref={form} className="bc-add">
          {brand === "eba" && (
            <LegacyProgress
              brand={brand}
              onDone={() => refresh((n) => n + 1)}
            />
          )}
          {mode === "add" && (
            <>
              <label className="bc-asset">
                Usar ativo existente
                <select
                  value={asset}
                  onChange={(e) => setAsset(e.target.value)}
                >
                  <option value="">Novo material</option>
                  {hub.assets
                    .filter(
                      (a) =>
                        latest(hub.assets).some(
                          (current) =>
                            current.id === a.id &&
                            current.version === a.version,
                        ) || a.id + "." + a.version === asset,
                    )
                    .map((a) => (
                      <option key={a.id} value={a.id + "." + a.version}>
                        {a.title}
                      </option>
                    ))}
                </select>
              </label>
              <MaterialForm
                key={asset}
                brand={brand}
                asset={hub.assets.find((a) => a.id + "." + a.version === asset)}
                onSaved={saved}
                cancel={() => setMode("view")}
              />
            </>
          )}
        </div>
      )}
      {!focus.id && (
        <div className="bc-library-layout" id="catalog-start" tabIndex={-1}>
          <Catalog
            guide={guide}
            readOnly={brandArchived}
            onArchived={hub.canTrash ? ()=>refresh(value=>value+1) : undefined}
            brand={brand}
            data={list.data}
            error={list.error}
            filters={filters}
            update={update}
            refs={refs}
            visit={visit}
            choose={choose}
            add={() => {
              setAsset("");
              setMode("add");
            }}
            retry={() => refresh((n) => n + 1)}
          />
          <aside className="bc-library-rail" aria-label="Sua seleção e ajuda">
            <button
              className="hub-panel bc-rail-link"
              onClick={showSelection}
              disabled={!refs.length}
            >
              <Bookmark size={24} />
              <span>
                <strong>Minha pauta</strong>
                <small>
                  {refs.length
                    ? refs.length + " de 5 materiais salvos"
                    : "Salve um material para começar"}
                </small>
              </span>
              <ArrowRight size={19} />
            </button>
            {refs.length > 0 ? (
              <section
                className="bc-rail-items hub-panel"
                aria-label="Materiais salvos"
              >
                {refs.map((ref) => (
                  <button
                    key={ref.id}
                    className="link-action"
                    onClick={() => visit(ref.id, ref.version)}
                  >
                    {ref.title}{staleRefs.has(ref.id) && " · Na Lixeira"}
                  </button>
                ))}
                <button
                  type="button"
                  className="crm-primary"
                  onClick={showSelection}
                >
                  Usar na pauta <ArrowRight size={17} />
                </button>
              </section>
            ) : (
              <section className="hub-panel bc-start-guide">
                <h2>Como começar</h2>
                <ol>
                  <li>Busque um assunto.</li>
                  <li>Abra um material.</li>
                  <li>Salve o que quiser usar.</li>
                </ol>
                <a className="bc-help-link" href={guide}>
                  <CircleHelp size={18} /> Guia passo a passo
                </a>
              </section>
            )}
          </aside>
        </div>
      )}
      {focus.id && (
        <section
          ref={result}
          className="bc-detail"
          tabIndex={-1}
          aria-label="Ficha do material"
        >
          {detail.error && (
            <div role="alert" className="hub-panel">
              <p>{detail.error}</p>
              <button
                className="crm-secondary"
                onClick={() => refresh((n) => n + 1)}
              >
                Tentar novamente
              </button>
            </div>
          )}
          {focus.id && !item && !detail.error && <p>Carregando material…</p>}
          {item && (
            <>
              <AccentSurface tone="quiet" className="bc-detail-hero" aria-labelledby="bc-detail-title">
                <p className="bc-tag">
                  <BookOpen size={18} /> {item.topic || item.kind}
                  {item.profile && " · " + item.profile}
                </p>
                <h1 id="bc-detail-title">{item.title}</h1>
                <p className="bc-detail-meta">
                  Versão {item.version}
                  {item.byline && " · " + item.byline}
                  {item.knowledge && " · " + reviewLabels[item.knowledge.status] + " · " + item.knowledge.category}
                </p>
                <div className="bc-actions">
                  {mode==="view" && <RecordFocusButton active={reading} onChange={active=>setFocusedId(active?item.id:"")}/>}
                  {!materialReadOnly && !reading && <RecordActions key={item.id} item={{kind:"material",id:item.id,scope:brand}} href={nameUrl(brand,"biblioteca",item.id)}/>}
                </div>
                <div className="bc-actions workspace-secondary-actions">
                  {!materialReadOnly && detail.data?.canReview && mode === "view" && (
                    <button className="crm-primary" disabled={reviewing} onClick={() => void approve(item.id, item.version)}>
                      Aprovar material
                    </button>
                  )}
                  {!materialReadOnly && !pendingReview && (
                    <>
                      <button className="crm-primary" onClick={() => open({ type: "edition", seed: { refs: [item] } })}>
                        <ArrowRight size={18} /> Usar este material
                      </button>
                      <SavedMaterialButton
                        title={item.title}
                        saved={selected}
                        limitReached={refs.length >= 5}
                        onToggle={() => choose(item)}
                      >
                        Salvar na pauta
                      </SavedMaterialButton>
                    </>
                  )}
                  {!materialReadOnly && <button className="crm-secondary" onClick={() => setMode("edit")}>Editar material</button>}
                  {!materialReadOnly && detail.data?.canTrash &&
                    <ArchiveAction item={{ kind: "material", scope: brand, target: item.id }} title={item.title}
                      onArchived={() => { setMode("view"); refresh((value) => value + 1); }} />}
                  {materialReadOnly && <span role="status">Material arquivado · somente leitura.</span>}
                </div>
              </AccentSurface>
              {!materialReadOnly && mode === "edit" && (
                <div ref={form}>
                  <MaterialForm
                    key={item.id + item.version}
                    brand={brand}
                    item={item}
                    onSaved={saved}
                    cancel={() => setMode("view")}
                  />
                </div>
              )}
              <div className="bc-detail-grid">
                <div className="bc-detail-content">
                  {!materialReadOnly && !reading && <ContextPanel record={{kind:"material",id:item.id,scope:brand}}/>}
                  {detail.data && capturing(detail.data) && (
                    <p role="status">
                      {detail.data.capture === "queued"
                        ? "Aguardando a extração do texto."
                        : "Extraindo trechos para a busca."}
                    </p>
                  )}
                  {detail.data?.capture === "failed" && (
                    <p>
                      Texto indisponível para extração. Você pode anotar um
                      trecho em Editar material.
                    </p>
                  )}
                  {item.note && (
                    <section className="hub-panel bc-detail-block">
                      <h2>
                        {item.kind === "Formato"
                          ? "Resumo do formato"
                          : item.knowledge || item.topic || item.note.length > 850
                            ? "Resumo rápido"
                            : "Sobre este material"}
                      </h2>
                      {item.note.length > 850 ? (
                        <>
                          <p>{materialExcerpt(item.note, 330)}</p>
                          <details>
                            <summary>Leitura completa da referência</summary>
                            <Body
                              text={item.note}
                              go={(id, a) =>
                                visit(id, undefined, undefined, undefined, a)
                              }
                            />
                          </details>
                        </>
                      ) : (
                        <Body
                          text={item.note}
                          go={(id, a) =>
                            visit(id, undefined, undefined, undefined, a)
                          }
                        />
                      )}
                    </section>
                  )}
                  {item.knowledge && <KnowledgeDetail knowledge={item.knowledge} />}
                  {!!item.segments.length && (
                    <section className="hub-panel bc-detail-block">
                      <h2>
                        {item.kind === "Formato"
                          ? "Estrutura do vídeo"
                          : item.topic
                            ? "Como aplicar"
                            : item.kind === "Tema"
                              ? "Ideias e referências"
                              : "Trechos e anotações"}
                      </h2>
                      <div
                        className={
                          item.kind === "Formato"
                            ? "bc-format-steps"
                            : "bc-segments"
                        }
                      >
                        {item.segments.map((s, i) => (
                          <div
                            key={i}
                            className="bc-segment"
                            id={s.anchor ? "bc-" + s.anchor : undefined}
                          >
                            {item.kind === "Formato" && i > 0 && (
                              <span className="bc-number">{i}</span>
                            )}
                            {s.second !== undefined || s.page ? (
                              <button
                                className="crm-secondary"
                                onClick={() =>
                                  visit(item.id, item.version, s.second, s.page)
                                }
                              >
                                {s.second !== undefined
                                  ? timeLabel(s.second)
                                  : "Página " + s.page}
                              </button>
                            ) : null}
                            <Body
                              text={s.text}
                              go={(id, a) =>
                                visit(id, undefined, undefined, undefined, a)
                              }
                            />
                          </div>
                        ))}
                      </div>
                    </section>
                  )}
                  {item.legacyStatus && (
                    <p>
                      Conferência do navegador local ·{" "}
                      {
                        {
                          planejada: "Planejada",
                          producao: "Em produção",
                          publicada:
                            "Marcada como publicada na Biblioteca local",
                        }[item.legacyStatus]
                      }
                    </p>
                  )}
                  {!materialReadOnly && item.kind === "Pauta" && (
                    <StartScript
                      key={item.id}
                      item={item}
                      brand={brand}
                      go={(id) => saved(id)}
                    />
                  )}
                  {item.script && (
                    <Recording
                      key={item.id + item.version}
                      item={item}
                      hub={hub}
                      readOnly={materialReadOnly}
                      changed={() => saved(item.id)}
                    />
                  )}
                  {detail.data?.uses.length ? (
                    <details>
                      <summary>Peças que usaram esta versão</summary>
                      {detail.data.uses.map((x) => (
                        <a
                          className="link-action"
                          key={x.id + x.version}
                          href={
                            nameUrl(brand, "editorial", x.id) +
                            "#edicao-" +
                            x.version
                          }
                        >
                          {x.title} · v{x.version}
                        </a>
                      ))}
                    </details>
                  ) : null}
                  {!pendingReview && (
                    <details className="hub-panel bc-analysis" open={materialReadOnly && new URLSearchParams(window.location.search).has("analise") || undefined}>
                      <summary>
                        <Sparkles size={19} /> {materialReadOnly ? "Histórico de análises" : "Analisar com IA"}
                      </summary>
                      <AiPanel
                        key={item.id + item.version}
                        brand={brand}
                        refs={[item]}
                        readOnly={materialReadOnly}
                        operation="analisar"
                        apply={apply}
                        visit={visit}
                      />
                    </details>
                  )}
                </div>
                <aside
                  className="bc-detail-rail"
                  aria-label="Exemplo e referências relacionadas"
                >
                  {(item.media || item.url) && (
                    <section className="hub-panel bc-detail-block">
                      <h2>
                        <Clapperboard size={21} />{" "}
                        {item.kind === "PDF"
                          ? "Ler o PDF"
                          : "Material de origem"}
                      </h2>
                      {item.media?.mime.startsWith("video/") && (
                        <video
                          key={item.id + ":" + item.version}
                          ref={player}
                          onTimeUpdate={(e) =>
                            positions.current.set(
                              item.id + ":" + item.version,
                              e.currentTarget.currentTime,
                            )
                          }
                          controls
                          playsInline
                          preload="metadata"
                          poster={
                            item.cover ? mediaUrl(brand, item, true) : undefined
                          }
                          src={mediaUrl(brand, item)}
                          onLoadedMetadata={(e) => {
                            e.currentTarget.currentTime =
                              safeTime(
                                focus.second,
                                e.currentTarget.duration,
                              ) ??
                              positions.current.get(
                                item.id + ":" + item.version,
                              ) ??
                              0;
                          }}
                        />
                      )}
                      {item.media?.mime === "application/pdf" && (
                        <object
                          aria-label={item.title}
                          key={item.id + String(focus.page)}
                          data={
                            mediaUrl(brand, item) + "#page=" + (focus.page || 1)
                          }
                          type="application/pdf"
                        >
                          <a href={mediaUrl(brand, item)}>Abrir PDF</a>
                        </object>
                      )}
                      {item.media?.mime.startsWith("image/") && (
                        // Authenticated R2 media must be requested directly with the viewer's session.
                        // eslint-disable-next-line @next/next/no-img-element
                        <img alt={item.title} src={mediaUrl(brand, item)} />
                      )}
                      {item.url && !item.media && (
                        <SocialPreview key={item.url} url={item.url} />
                      )}
                      {item.url && (
                        <a
                          className="link-action"
                          href={item.url}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Abrir publicação original ↗
                        </a>
                      )}

                      {item.kind === "PDF" && item.media && (
                        <a
                          className="crm-secondary"
                          href={
                            mediaUrl(brand, item) + "#page=" + (focus.page || 1)
                          }
                          target="_blank"
                          rel="noreferrer"
                        >
                          Abrir PDF em outra guia
                        </a>
                      )}
                    </section>
                  )}
                  {!item.media && example && (
                    <section className="hub-panel bc-detail-block">
                      <h2>
                        <Play size={21} /> Exemplo prático
                      </h2>
                      {example.preview && (
                        <MaterialPreview brand={brand} item={example} />
                      )}
                      <p>{example.title}</p>
                      <button
                        className="crm-primary"
                        onClick={() => visit(example.id, example.version)}
                      >
                        Abrir referência <ArrowRight size={17} />
                      </button>
                    </section>
                  )}
                  {detail.data?.related.length ? (
                    <details className="hub-panel bc-related" open>
                      <summary>Materiais relacionados</summary>
                      {detail.data.related.map((x) => (
                        <button
                          className="bc-related-link"
                          key={x.id}
                          onClick={() => visit(x.id)}
                        >
                          <span>
                            <small>{x.kind}</small>
                            <strong>{x.title}</strong>
                          </span>
                          <ArrowRight size={17} />
                        </button>
                      ))}
                    </details>
                  ) : null}
                </aside>
              </div>
            </>
          )}
        </section>
      )}
      {!focus.id && !selectionOpen && !!refs.length && (
        <div className="bc-mobile-selection">
          <button className="crm-primary" onClick={showSelection}>
            <Bookmark size={18} /> Minha pauta ({refs.length})
          </button>
        </div>
      )}
    </div>
  );
}
