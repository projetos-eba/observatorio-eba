"use client";

import { LibraryRadarContext } from "../../radar/ui";
import "../../radar/workspace.css";
import { ContextPanel, ProjectDialog } from "../../projetos/context-panel";
import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Bookmark,
  CircleHelp,
  Clapperboard,
  Play,
  Layers,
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
import { StudyEditor } from "./study-editor";
import { MindMapPanel } from "./mind-map";
import { Shelf, emptyShelf, quickLinks, type ShelfFilter } from "./library-shelf";
import { ObserveReading, ReadingPanel, readingBlocks, StudyBlocks, studyPath, useReading } from "./study-reader";
import { contentFor, draftFor, type DraftRecord, type LibraryShelf, type ReadingPosition } from "./study";
import { externalVideo, type ExternalVideo } from "./video-source";
import { reviewLabels } from "./knowledge-contract";
import { json, mediaUrl, timeLabel, type EditorialSeed, type Summary } from "./model";
import { activePieces, editionFor, latest, nameUrl, type HubData } from "../model";
import type { Dialog } from "../forms";
import "./workspace.css";
import "./visual.css";
import "./p08.css";
function ExternalPlayback({ source, title }: { source: ExternalVideo; title: string }) {
  const [enabled, enable] = useState(false);
  if (!enabled) return (
    <div className="p08-video-placeholder">
      <button type="button" className="crm-primary" onClick={() => enable(true)}>
        <Play size={18} /> Carregar vídeo
      </button>
    </div>
  );
  return source.kind === "file" ? (
    <video src={source.src} aria-label={title} controls playsInline preload="metadata" />
  ) : (
    <iframe
      title={title}
      src={source.src}
      allow="encrypted-media; picture-in-picture; fullscreen"
      allowFullScreen
      referrerPolicy="strict-origin-when-cross-origin"
      className="bc-embed"
    />
  );
}

function SocialPreview({ url }: { url: string }) {
  const [enabled, enable] = useState(false);
  if (!URL.canParse(url)) return null;
  const source = new URL(url);
  const post = /^\/p\/([\w-]+)\/?$/.exec(source.pathname);
  if (source.hostname.replace(/^www\./, "") !== "instagram.com" || !post) return null;
  return enabled ? (
    <iframe
      title="Prévia da publicação original"
      src={"https://www.instagram.com/p/" + post[1] + "/embed/"}
      allowFullScreen
      referrerPolicy="strict-origin-when-cross-origin"
      className="bc-embed"
    />
  ) : (
    <button type="button" className="crm-secondary" onClick={() => enable(true)}>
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
  const [shelfFilter,setShelfFilter]=useState<ShelfFilter>(emptyShelf);
  const [layout,setLayout]=useState<"cards" | "list">("cards");
  const [newBusy,setNewBusy]=useState(false);
  const [editor,setEditor]=useState<{id:string;seed?:DraftRecord;fallback?:DraftRecord}>();
  const shelf=useData<LibraryShelf>(studyPath(brand),tick);
  const storedDraft=useData<{draft:DraftRecord|null}>(editor && !editor.seed ? studyPath(brand,{id:editor.id,rascunho:"1"}) : "",tick);
  const catalogPosition=useRef<number | undefined>(undefined);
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
      setEditor(undefined);
      combine(false);
    };
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);
  const player = useRef<HTMLVideoElement>(null);
  const result = useRef<HTMLElement>(null);
  const selection = useRef<HTMLElement>(null);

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
          acesso:shelfFilter.quick,colecao:shelfFilter.collection,projeto:shelfFilter.project,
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
    if (!focus.id && id) catalogPosition.current=window.scrollY;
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
    setEditor(undefined);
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
    if (focusId || catalogPosition.current===undefined) panel?.scrollIntoView({ block: "start" });
  }, [focusId]);
  useEffect(() => {
    if (focusId || !list.data || catalogPosition.current===undefined) return;
    const y=catalogPosition.current;
    catalogPosition.current=undefined;
    const frame=requestAnimationFrame(() => window.scrollTo({top:y}));
    return () => cancelAnimationFrame(frame);
  },[focusId,list.data]);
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
    setEditor(undefined);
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
  const study=item ? contentFor(item) : undefined;
  const attachedVideo = item?.media?.mime.startsWith("video/");
  const sourceVideo = item?.url ? externalVideo(item.url) : undefined;
  const blockVideoUrl = study?.blocks.find(block =>
    (block.kind === "example" || block.kind === "techniques") && block.url && externalVideo(block.url),
  )?.url;
  const relatedVideo = detail.data?.relatedVideo;
  const videoUrl = sourceVideo ? item?.url : blockVideoUrl || (relatedVideo?.kind === "external" ? relatedVideo.url : undefined);
  const remoteVideo = videoUrl ? externalVideo(videoUrl) : undefined;
  const linkedFile = relatedVideo?.kind === "stored" && !remoteVideo ? relatedVideo : undefined;
  const hasVideo = attachedVideo || remoteVideo || linkedFile;
  const showSource = item && (item.media && !attachedVideo || item.url && !sourceVideo);

  const readBlocks=item ? readingBlocks(item) : [];
  const readState=useReading(brand,item,!materialReadOnly && mode==="view" && !editor);
  const relatedTitles=Object.fromEntries((detail.data?.related ?? []).map(record => [record.id,record.title]));
  function resume(id:string,position?:ReadingPosition,version?:number) {
    if (position?.kind==="section") visit(id,version,undefined,undefined,position.value);
    else if (position?.kind==="pdf") visit(id,version,undefined,position.value);
    else if (position?.kind==="video") visit(id,version,position.value);
    else visit(id,version);
  }
  function editStudy(value:NonNullable<typeof item>) {
    const seed={id:value.id,base:value.version,revision:0,data:draftFor(value)};
    setEditor({id:value.id,fallback:seed});
  }
  const draft=editor?.seed ?? (storedDraft.data ? storedDraft.data.draft ?? editor?.fallback : undefined);
  const editable=!materialReadOnly && !focus.version && (!item?.knowledge || !!detail.data?.canEditKnowledge);
  const shelfTitle=quickLinks.find(([value]) => value===shelfFilter.quick)?.[1]
    ?? shelf.data?.collections.find(collection => collection.id===shelfFilter.collection)?.title
    ?? shelf.data?.projects.find(project => project.id===shelfFilter.project)?.title;
  if (editor) return <div className="bc">
    {draft ? <StudyEditor key={draft.id} brand={brand} initial={draft}
      references={detail.data?.related} onLeave={() => {setEditor(undefined);refresh(n => n+1);}} onPublish={saved}/>
      : <div className="p08-panel"><button className="crm-secondary" type="button" onClick={() => setEditor(undefined)}>Voltar</button>
        {storedDraft.error || storedDraft.data ? <p role="alert">{storedDraft.error || "Rascunho indisponível."}</p> : <p role="status">Carregando rascunho…</p>}</div>}
  </div>;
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
      {!brandArchived && mode==="add" && <div className="p08-material-modal">
        <ProjectDialog title="Adicionar material" busy={newBusy} close={() => setMode("view")}>
          <p className="p08-modal-intro">Capture uma fonte e organize o material na Biblioteca Visual.</p>
          <details className="p08-more-options"><summary>Usar ativo existente</summary>
            <label>Ativo<select value={asset} onChange={event => setAsset(event.target.value)}>
              <option value="">Novo material</option>
              {latest(hub.assets).map(value => <option key={value.id+"."+value.version} value={value.id+"."+value.version}>{value.title}</option>)}
            </select></label>
          </details>
          <MaterialForm key={asset} brand={brand} asset={hub.assets.find(value => value.id+"."+value.version===asset)}
            onSaved={saved} cancel={() => setMode("view")} onBusy={setNewBusy} onDraft={seed => {setMode("view");setEditor({id:seed.id,seed});}}/>
          {brand==="eba" && <LegacyProgress brand={brand} onDone={() => refresh(n => n+1)}/>}
        </ProjectDialog>
      </div>}
      {!focus.id && <div id="catalog-start" tabIndex={-1}>
        <Catalog guide={guide} readOnly={brandArchived} onArchived={hub.canTrash ? () => refresh(n => n+1) : undefined}
          brand={brand} data={list.data} error={list.error} filters={filters} update={update} refs={refs} choose={choose}
          layout={layout} setLayout={setLayout} topics={shelf.data?.topics.map(topic => topic.title) ?? []}
          openItem={entry => resume(entry.id,entry.position,entry.readingVersion===entry.version ? undefined : entry.readingVersion)}
          shelfTitle={shelfTitle} clearShelf={() => {setShelfFilter(emptyShelf);update({page:1});}}
          add={() => {setAsset("");setMode("add");}} retry={() => refresh(n => n+1)}
          rail={<div className="p08-catalog-rail">
            <Shelf brand={brand} data={shelf.data} error={shelf.error} filter={shelfFilter}
              onFilter={value => {setShelfFilter(value);update({page:1});}} onRefresh={() => refresh(n => n+1)}
              onDraft={id => setEditor({id})} readOnly={brandArchived}/>
            {!!refs.length && <button className="crm-secondary p08-pauta-link" onClick={showSelection}><Bookmark size={17}/> Minha pauta ({refs.length})</button>}
          </div>}/>
      </div>}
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
              <AccentSurface variant="wave" className="bc-detail-hero p08-detail-hero" aria-labelledby="bc-detail-title">
                <p className="bc-tag">
                  <BookOpen size={18} /> {item.kind}
                  {item.profile && " · " + item.profile}
                </p>
                <h1 id="bc-detail-title">{item.title}</h1>
                {item.kind==="Formato" && item.note && <p className="p08-format-intro">{materialExcerpt(item.note,195)}</p>}
                {!!(study?.tags.length || item.tags?.length || item.topic) && <div className="p08-tags">{[...new Set([item.topic,...study?.tags ?? item.tags ?? []])].filter(Boolean).map(tag => <span key={tag}>{tag}</span>)}</div>}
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
                        <ArrowRight size={18} /> {item.kind==="Formato" ? "Usar formato" : "Usar este material"}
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
                  {editable && <button className="crm-secondary" onClick={() => {
                    if (study || ["Estudo","Formato","Gancho"].includes(item.kind)) editStudy(item);
                    else setMode("edit");
                  }}>Editar material</button>}
                  {!materialReadOnly && detail.data?.canTrash &&
                    <ArchiveAction item={{ kind: "material", scope: brand, target: item.id }} title={item.title}
                      onArchived={() => { setMode("view"); refresh((value) => value + 1); }} />}
                  {materialReadOnly && <span role="status">Material arquivado · somente leitura.</span>}
                </div>
              </AccentSurface>
              {editable && mode === "edit" && (
                <div className="p08-material-modal"><ProjectDialog title="Editar material" busy={newBusy} close={() => setMode("view")}>
                  <MaterialForm
                    key={item.id + item.version}
                    brand={brand}
                    item={item}
                    onSaved={saved}
                    cancel={() => setMode("view")} onBusy={setNewBusy}
                  />
                </ProjectDialog></div>
              )}
              <div className="bc-detail-grid">
                <div className="bc-detail-content">
                  {study && <>
                    <StudyBlocks blocks={readBlocks} checks={readState.checks} kind={item.kind}
                      onCheck={materialReadOnly ? undefined : (id,on) => void readState.write({action:"check",check:id,on},{checks:{[id]:on}})}
                      use={materialReadOnly || pendingReview ? undefined : () => open({type:"edition",seed:{refs:[item]}})}/>
                    {!materialReadOnly && mode==="view" && <ObserveReading blocks={readBlocks} capture={readState.capture}/>}
                    {study.map.nodes.length>0 && <MindMapPanel study={study} brand={brand} titles={relatedTitles}/>}
                  </>}
                  {!study && item.note && (
                    <section className="hub-panel bc-detail-block">
                      <h2>
                        {item.kind === "Formato"
                          ? "Resumo do formato"
                          : item.kind === "Estudo"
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

                  {detail.data && capturing(detail.data) && (
                    <p role="status">
                      {detail.data.capture === "queued"
                        ? "Fonte disponível. A extração de texto está pendente."
                        : "Extraindo trechos para a busca."}
                    </p>
                  )}
                  {detail.data?.capture === "failed" && (
                    <p>
                      Texto indisponível para extração. Você pode anotar um
                      trecho em Editar material.
                    </p>
                  )}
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
                  aria-label="Mídia, progresso e referências"
                >
                  {hasVideo && (
                    <section className="p08-panel p08-video-panel" aria-label={attachedVideo || sourceVideo ? "Vídeo do material" : "Vídeo de referência"}>
                      <h2><span className="p08-small-icon"><Play size={21}/></span>{attachedVideo || sourceVideo ? "Vídeo do material" : "Vídeo de referência"}</h2>
                      {attachedVideo && (
                        <video
                          key={item.id + ":" + item.version}
                          aria-label={item.title}
                          ref={player}
                          onTimeUpdate={event => {
                            const {currentTime,duration}=event.currentTarget;
                            positions.current.set(item.id+":"+item.version,currentTime);
                            if (currentTime>=5 && Number.isFinite(duration) && duration>0)
                              readState.capture({kind:"video",value:Math.floor(currentTime/5)*5},Math.min(99,Math.floor(currentTime/duration*100)));
                          }}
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
                      {!attachedVideo && remoteVideo && <ExternalPlayback key={remoteVideo.src} source={remoteVideo} title={sourceVideo ? item.title : blockVideoUrl ? "Vídeo do exemplo" : relatedVideo?.title ?? "Vídeo de referência"} />}
                      {!attachedVideo && linkedFile && (
                        <video key={linkedFile.id + ":" + linkedFile.version} aria-label={linkedFile.title} controls playsInline
                          preload="metadata" src={mediaUrl(brand, linkedFile)} poster={linkedFile.cover ? mediaUrl(brand, linkedFile, true) : undefined} />
                      )}
                      {linkedFile && !attachedVideo && (
                        <button type="button" className="link-action" onClick={() => visit(linkedFile.id, linkedFile.version)}>
                          {linkedFile.title} <ArrowRight size={16} />
                        </button>
                      )}
                      {videoUrl && (!attachedVideo || sourceVideo) && <a className="link-action" href={videoUrl} target="_blank" rel="noreferrer">Abrir vídeo original ↗</a>}
                    </section>
                  )}
                  {!materialReadOnly && <ReadingPanel value={readState}
                    progress={!!readBlocks.length || !!item.media} sections={readBlocks.length}
                    resume={() => resume(item.id,readState.position ?? undefined,focus.version)} after={null}/>}
                  {!materialReadOnly && !pendingReview && brand==="eba" && <LibraryRadarContext id={item.id} version={item.version}/>}
                  {!materialReadOnly && <ContextPanel record={{kind:"material",id:item.id,scope:brand}}/>}
                  {!materialReadOnly && <details className="p08-panel p08-shelf-collections">
                    <summary><Layers size={18}/> Coleções e versões</summary>
                    {readState.collections.map(collection => <label className="p08-check" key={collection.id}>
                      <input type="checkbox" checked={!!collection.selected}
                        onChange={event => void readState.write({action:"collect",collection:collection.id,on:event.target.checked},undefined,true)}/>{collection.title}
                    </label>)}
                    {editable && study && <button className="link-action" type="button" onClick={() => setMode("edit")}>Editar fonte e trechos</button>}
                    {readState.versions.map(ref => <button className="link-action" type="button" key={ref.version}
                      onClick={() => visit(item.id,ref.version===readState.versions[0]?.version ? undefined : ref.version)}>Versão {ref.version}{ref.version===item.version ? " · Em leitura" : ""}</button>)}
                    {!!focus.version && !!readState.versions[0] && item.version!==readState.versions[0].version && (!item.knowledge || detail.data?.canEditKnowledge) &&
                      <button className="crm-secondary" type="button" onClick={() => void readState.write({action:"restore",head:readState.versions[0].version}).then(ok => {if(ok)saved(item.id);})}>Restaurar como nova versão</button>}
                  </details>}
                  {showSource && (
                    <section className="hub-panel bc-detail-block p08-source-card" data-document={Boolean(item.media || item.url && !study) || undefined}>
                      <h2>
                        <Clapperboard size={21} />{" "}
                        {item.kind === "PDF"
                          ? "Ler o PDF"
                          : "Material de origem"}
                      </h2>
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

                      {item.media?.mime==="application/pdf" && !materialReadOnly && <form className="p08-page-form" onSubmit={event => {
                        event.preventDefault();
                        const page=Number(new FormData(event.currentTarget).get("page"));
                        visit(item.id,focus.version,undefined,page);
                        readState.capture({kind:"pdf",value:page},0);
                      }}><label>Página <input key={focus.page} name="page" type="number" min="1" max="200" defaultValue={focus.page ?? 1} required/></label>
                        <button className="crm-secondary">Abrir e salvar posição</button>
                      </form>}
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
                  {!item.media && example && (!hasVideo || example.kind === "PDF") && (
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
