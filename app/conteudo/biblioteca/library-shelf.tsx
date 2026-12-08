"use client";
import {
  ArrowRight,
  BookOpen,
  Bookmark,
  Clock,
  Folder,
  Layers,
  Plus,
  Star,
} from "lucide-react";
import { useState } from "react";
import { ProjectDialog } from "../../projetos/context-panel";
import { json } from "./model";
import { studyPath } from "./study-reader";
import type { LibraryCollection, LibraryShelf } from "./study";

export const quickLinks = [
  ["favoritos", "Favoritos", Star],
  ["recentes", "Recentes", Clock],
  ["depois", "Ler depois", Bookmark],
  ["continuar", "Continuar estudando", BookOpen],
] as const;
export type QuickFilter = (typeof quickLinks)[number][0] | "";
export type ShelfFilter = {
  quick: QuickFilter;
  collection: string;
  project: string;
};
export const emptyShelf: ShelfFilter = {
  quick: "",
  collection: "",
  project: "",
};

export function Shelf({
  brand,
  data,
  filter,
  onFilter,
  onRefresh,
  onDraft,
  readOnly,
  error,
}: {
  brand: string;
  data?: LibraryShelf;
  filter: ShelfFilter;
  onFilter: (value: ShelfFilter) => void;
  onRefresh: () => void;
  onDraft: (id: string) => void;
  readOnly: boolean;
  error?: string;
}) {
  const [editing, setEditing] = useState<LibraryCollection>();
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function save(archived = false) {
    if (!editing || busy) return;
    setBusy(true);
    setMessage("");
    try {
      await json(studyPath(brand), {
        action: "collection",
        id: editing.id,
        title: title.trim(),
        archived,
      });
      if (archived && filter.collection === editing.id) onFilter(emptyShelf);
      onRefresh();
      setEditing(undefined);
    } catch (problem) {
      setMessage((problem as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function edit(item: LibraryCollection) {
    setEditing(item);
    setTitle(item.title);
    setMessage("");
  }
  return (
    <aside className="p08-discovery" aria-label="Acesso rápido e coleções">
      <section className="p08-panel p08-quick-panel">
        <h2>
          <Bookmark size={21} /> Acesso rápido
        </h2>
        {quickLinks.map(([value, label, Icon]) => (
          <button
            key={value}
            className="p08-quick-row"
            type="button"
            aria-pressed={filter.quick === value}
            onClick={() =>
              onFilter({
                ...emptyShelf,
                quick: filter.quick === value ? "" : value,
              })
            }
          >
            <Icon size={17} /> {label}
            <ArrowRight size={16} />
          </button>
        ))}
      </section>
      <details className="p08-panel p08-shelf-collections">
        <summary>
          <Folder size={18} /> Coleções
        </summary>
        {!readOnly && (
          <button
            className="crm-secondary"
            type="button"
            onClick={() => edit({ id: crypto.randomUUID(), title: "" })}
          >
            <Plus size={16} /> Nova coleção
          </button>
        )}
        {data?.collections.map((item) => (
          <div className="p08-collection-row" key={item.id}>
            <button
              type="button"
              aria-pressed={filter.collection === item.id}
              className="link-action"
              onClick={() => onFilter({ ...emptyShelf, collection: item.id })}
            >
              {item.title}
            </button>
            {!readOnly && (
              <button
                type="button"
                className="icon-action"
                onClick={() => edit(item)}
                aria-label={"Gerenciar coleção " + item.title}
              >
                ⋯
              </button>
            )}
          </div>
        ))}
        {!!data?.projects.length && (
          <>
            <h3>Projetos</h3>
            {data.projects.map((item) => (
              <button
                className="link-action"
                type="button"
                key={item.id}
                aria-pressed={filter.project === item.id}
                onClick={() => onFilter({ ...emptyShelf, project: item.id })}
              >
                {item.title}
              </button>
            ))}
          </>
        )}
      </details>
      {!readOnly && !!data?.drafts.length && (
        <details className="p08-panel p08-shelf-collections">
          <summary>
            <Layers size={18} /> Rascunhos ({data.drafts.length})
          </summary>
          {data.drafts.map((item) => (
            <button
              key={item.id}
              type="button"
              className="link-action"
              onClick={() => onDraft(item.id)}
            >
              {item.title || "Material sem título"}
            </button>
          ))}
        </details>
      )}
      {error && (
        <p role="alert">
          {error}{" "}
          <button className="link-action" type="button" onClick={onRefresh}>
            Tentar novamente
          </button>
        </p>
      )}
      {editing && (
        <div className="p08-collection-modal">
          <ProjectDialog
            title={editing.title ? "Editar coleção" : "Nova coleção"}
            busy={busy}
            close={() => setEditing(undefined)}
          >
            <form
              className="p08-collection-form"
              onSubmit={(event) => {
                event.preventDefault();
                void save();
              }}
            >
              <label>
                Nome da coleção
                <input
                  autoFocus
                  required
                  maxLength={80}
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                />
              </label>
              <div className="bc-actions">
                {editing.title && (
                  <button
                    className="crm-secondary"
                    type="button"
                    onClick={() => void save(true)}
                    disabled={busy || !title.trim()}
                  >
                    Arquivar coleção
                  </button>
                )}
                <button
                  className="crm-primary"
                  disabled={busy || !title.trim()}
                >
                  Salvar coleção
                </button>
              </div>
              {message && <p role="alert">{message}</p>}
            </form>
          </ProjectDialog>
        </div>
      )}
    </aside>
  );
}
