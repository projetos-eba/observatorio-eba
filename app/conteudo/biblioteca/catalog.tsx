"use client";
import { AccentSurface } from "../../workspace/accent-surface";
import type { ReactNode } from "react";
import { ArchiveAction } from "../../lixeira/archive-action";
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  CircleHelp,
  Clapperboard,
  FileText,
  Film,
  FlaskConical,
  LayoutGrid,
  Layers,
  Link2,
  List as ListIcon,
  Plus,
  Search,
  Target,
  Zap,
} from "lucide-react";
import type { List } from "./client";
import { reviewLabels } from "./knowledge-contract";
import { SavedMaterialButton } from "./saved-material-button";
import {
  kinds,
  mediaUrl,
  profiles,
  studyTopics,
  type CatalogItem,
  type Selection,
  type Summary,
} from "./model";

const icons = {
  Vídeo: Film,
  PDF: FileText,
  Artigo: FileText,
  "Link social": Link2,
  Gancho: Zap,
  Dor: Target,
  Pauta: CalendarDays,
  Formato: Layers,
  Experimento: FlaskConical,
  Estudo: BookOpen,
  Tema: Target,
  Roteiro: Clapperboard,
  Ativo: Layers,
};

export function materialExcerpt(text: string, limit = 180) {
  const paragraphs = text.trim().split(/\n\s*\n/);
  const written =
    paragraphs.find((p) => !/^(?:\*\*)?(?:Origem|Fonte)\./i.test(p)) || "";
  const plain = written
    .replace(
      /^(?:\*\*)?(?:Abertura e forma|Proposta da fonte)\.(?:\*\*)?\s*/i,
      "",
    )
    .replace(/\[([^\]\n]+)\]\([^)\n]+\)/g, "$1")
    .replace(/(^|\n)\s*(?:#+\s*|[-*]\s+)/g, " ")
    .replace(/[*`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return plain.length <= limit
    ? plain
    : plain.slice(0, limit).replace(/\s+\S*$/, "") + "…";
}

export function MaterialPreview({
  brand,
  item,
}: {
  brand: string;
  item: CatalogItem;
}) {
  const Icon = icons[item.kind] || BookOpen;
  return (
    <div className="bc-cover" data-kind={item.kind} aria-hidden="true">
      {item.preview ? (
        // The authenticated media route uses the viewer's session.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={mediaUrl(brand, item, item.preview === "cover")}
          alt=""
          loading="lazy"
          decoding="async"
        />
      ) : (
        <div className="bc-cover-type">
          <Icon size={34} />
          <span>{item.kind}</span>
        </div>
      )}
      {item.preview && (
        <span className="bc-cover-badge">
          <Icon size={16} /> {item.kind}
        </span>
      )}
    </div>
  );
}

type Filters = {
  term: string;
  kind: string;
  topic: string;
  profile: string;
  order: string;
  page: number;
};
export const defaultFilters: Filters = {
  term: "",
  kind: "",
  topic: "",
  profile: "",
  order: "",
  page: 1,
};
export function Catalog({
  data,
  error,
  brand,
  filters,
  update,
  refs,
  choose,
  add,
  retry,
  guide,
  readOnly = false,
  onArchived,
  rail, layout, setLayout, openItem, topics, shelfTitle, clearShelf,
}: {
  data?: List;
  error?: string;
  brand: string;
  filters: Filters;
  update: (f: Partial<Filters>) => void;
  refs: Selection;
  openItem:(item:CatalogItem)=>void;
  rail:ReactNode; layout:"cards" | "list"; setLayout:(value:"cards" | "list")=>void; topics:string[];
  shelfTitle?:string; clearShelf:()=>void;
  choose: (item: Summary) => void;
  add: () => void;
  retry: () => void;
  guide: string;
  readOnly?: boolean;
  onArchived?: () => void;
}) {
  const { term, kind, topic, profile, order, page } = filters;
  const themes=[...new Set([...topics,...studyTopics,...topic ? [topic] : []])].slice(0,16);
  return (
    <section className="bc-catalog p08-catalog" aria-label="Acervo">
      <div className="p08-catalog-top">
      <div className="p08-catalog-tools">
      <AccentSurface variant="wave" className="p08-catalog-hero">
        <p className="p08-kicker"><Layers size={17}/> Biblioteca Visual</p>
        <h1>Catálogo de materiais<span>.</span></h1>
        <p>Encontre estudos, formatos, ganchos e referências para aplicar no seu trabalho.</p>
      </AccentSurface>
      <div className="bc-toolbar">
        <label className="bc-search">
          <Search size={22} aria-hidden="true" />
          <input
            type="search"
            aria-label="Buscar na Biblioteca"
            placeholder="Busque por assunto, frase ou código"
            value={term}
            onChange={(e) => update({ term: e.target.value })}
          />
        </label>
        {!readOnly && <button className="crm-primary" onClick={add}>
          <Plus size={19} /> Adicionar material
        </button>}
      </div>
      <div className="bc-categories p08-themes" aria-label="Temas da Biblioteca">
        {["",...themes].map(value => <button key={value} type="button" className="crm-secondary"
          aria-pressed={topic===value} onClick={() => update({topic:value})}>{value || "Todos os temas"}</button>)}
      </div>
      <details className="bc-filters">
        <summary>Mais filtros</summary>
        <div className="bc-actions">
          <label>
            Tipo de material
            <select
              value={kind}
              onChange={(e) => update({ kind: e.target.value })}
            >
              <option value="">Todos os tipos</option>
              {kinds.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          <label>
            Perfil
            <select
              value={profile}
              onChange={(e) => update({ profile: e.target.value })}
            >
              <option value="">Todos os perfis</option>
              {profiles.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
          <label>
            Ordenar por
            <select
              value={order}
              onChange={(e) => update({ order: e.target.value })}
            >
              <option value="">Relevância</option>
              <option value="novos">Mais recentes</option>
              <option value="titulo">Título</option>
            </select>
          </label>
        </div>
      </details>
      </div>
      {rail}
      </div>
      <div className="bc-catalog-bar">
        {shelfTitle && <span className="p08-active-shelf">{shelfTitle}<button className="link-action" type="button" onClick={clearShelf}>Limpar seleção</button></span>}
        <h2 aria-live="polite">
          {data
            ? data.total === 1
              ? "1 material"
              : data.total.toLocaleString("pt-BR") + " materiais"
            : "Materiais"}
        </h2>
        <div className="bc-actions">
          {(term || kind || topic || profile || order) && (
            <button
              className="link-action"
              onClick={() => update(defaultFilters)}
            >
              Limpar filtros
            </button>
          )}
          <div
            className="bc-view-toggle"
            role="group"
            aria-label="Exibição do acervo"
          >
            <button
              className="crm-secondary"
              aria-pressed={layout === "cards"}
              onClick={() => setLayout("cards")}
            >
              <LayoutGrid size={16} /> Cartões
            </button>
            <button
              className="crm-secondary"
              aria-pressed={layout === "list"}
              onClick={() => setLayout("list")}
            >
              <ListIcon size={16} /> Lista
            </button>
          </div>
        </div>
      </div>
      {error && (
        <div role="alert" className="hub-panel">
          <p>{error}</p>
          <button className="crm-secondary" onClick={retry}>
            Tentar novamente
          </button>
        </div>
      )}
      {!data && !error && <p role="status">Buscando materiais…</p>}
      {data && !data.items.length && (
        <div className="bc-empty" data-eba-surface="soft-light">
          <BookOpen size={28} />
          <h3>Nenhum material encontrado</h3>
          <p>Tente outro assunto ou limpe os filtros.</p>
          <button
            className="crm-secondary"
            onClick={() => { clearShelf(); update(defaultFilters); }}
          >
            Mostrar todos os materiais
          </button>
        </div>
      )}
      <div className="bc-gallery" data-layout={layout}>
        {data?.items.map((item) => {
          const saved = refs.some((r) => r.id === item.id);
          return (
            <article className="bc-card" data-eba-surface="soft-light" key={item.id}>
              <button
                className="bc-cover-button"
                type="button"
                aria-label={"Ver " + item.title}
                onClick={() => openItem(item)}
              >
                <MaterialPreview brand={brand} item={item} />
              </button>
              <div className="bc-card-info">
                <div className="bc-card-meta">
                  <span>
                    {item.kind}
                    {item.profile ? " · " + item.profile : ""}
                  </span>
                  {item.id.length < 20 && <span>{item.id}</span>}
                </div>
                <h3>{item.title}</h3>
                {item.reviewStatus === "pending_review" && <p>{reviewLabels.pending_review} · Muse AI</p>}
                {item.excerpt && <p>{materialExcerpt(item.excerpt)}</p>}
                {!!(item.tags?.length || item.topic) && <div className="p08-tags">{[...new Set([item.topic,...item.tags ?? []])].filter(Boolean).slice(0,3).map(tag => <span key={tag}>{tag}</span>)}</div>}
                <div className="bc-card-actions">
                  <button
                    className="crm-primary"
                    onClick={() => openItem(item)}
                  >
                    {item.position ? "Retomar leitura" : "Ver material"} <ArrowRight size={15} />
                  </button>
                  {!readOnly && item.reviewStatus !== "pending_review" && (
                    <SavedMaterialButton
                      title={item.title}
                      saved={saved}
                      limitReached={refs.length >= 5}
                      onToggle={() => choose(item)}
                    >
                      Salvar na pauta
                    </SavedMaterialButton>
                  )}
                  {!readOnly && onArchived && <ArchiveAction item={{kind:"material",scope:brand,target:item.id}}
                    title={item.title} onArchived={onArchived}/>}
                </div>
              </div>
            </article>
          );
        })}
      </div>
      {(page > 1 || data?.next) && (
        <nav className="bc-pagination" aria-label="Paginação dos materiais">
          <button
            className="crm-secondary"
            disabled={page === 1}
            onClick={() => update({ page: page - 1 })}
          >
            Página anterior
          </button>
          <span>
            Página {page}
            {data ? " de " + Math.max(1, Math.ceil(data.total / 24)) : ""}
          </span>
          <button
            className="crm-secondary"
            disabled={!data?.next}
            onClick={() => update({ page: page + 1 })}
          >
            Próxima página
          </button>
        </nav>
      )}
      <a className="bc-help-link" href={guide}>
        <CircleHelp size={18} /> Veja como usar a Biblioteca
      </a>
    </section>
  );
}
