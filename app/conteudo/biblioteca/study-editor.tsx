"use client";

import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  ChevronDown,
  Eye,
  GitFork,
  Layers,
  Link2,
  Plus,
  Save,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { ProjectDialog } from "../../projetos/context-panel";
import { AccentSurface } from "../../workspace/accent-surface";
import { MapView } from "./mind-map";
import { json, kinds, profiles, type Selection } from "./model";
import { ReferencePicker } from "./picker";
import {
  blockLabels,
  evidenceLabels,
  filledBlocks,
  type DraftRecord,
  type StudyBlock,
  type StudyDraft,
} from "./study";
import { StudyBlocks, studyPath } from "./study-reader";

const blockKinds = Object.keys(blockLabels) as StudyBlock["kind"][];

export function StudyEditor({
  brand,
  initial,
  onLeave,
  onPublish,
  references = [],
}: {
  brand: string;
  initial: DraftRecord;
  onLeave: () => void;
  onPublish: (id: string) => void;
  references?: Selection;
}) {
  const [draft, setDraft] = useState(initial.data);
  const [saving, setSaving] = useState(false);
  const [savedSignature, setSavedSignature] = useState(
    initial.revision ? JSON.stringify(initial.data) : "",
  );
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState(false);
  const [addKind, setAddKind] = useState<StudyBlock["kind"]>("concepts");
  const [refs, setRefs] = useState<Selection>(
    initial.data.related.map(
      (id) =>
        references.find((ref) => ref.id === id) ?? {
          id,
          title: "Material relacionado",
          version: 1,
          profile: "",
          kind: "Estudo",
        },
    ),
  );
  const revision = useRef(initial.revision);
  const published = useRef(false);
  const lastSaved = useRef(JSON.stringify(initial.data));
  const queue = useRef<Promise<boolean>>(Promise.resolve(true));
  const url = studyPath(brand);
  const persist = useCallback(
    (data: StudyDraft, force = false) => {
      const signature = JSON.stringify(data);
      queue.current = queue.current.then(async () => {
        if (published.current) return false;
        if (lastSaved.current === signature && (!force || revision.current))
          return true;
        setSaving(true);
        try {
          const result = await json<{ revision: number }>(url, {
            action: "draft",
            id: initial.id,
            base: initial.base,
            revision: revision.current,
            data,
          });
          revision.current = result.revision;
          lastSaved.current = signature;
          setSavedSignature(signature);
          setError("");
          return true;
        } catch (problem) {
          setError((problem as Error).message);
          return false;
        } finally {
          setSaving(false);
        }
      });
      return queue.current;
    },
    [initial.base, initial.id, url],
  );
  useEffect(() => {
    if (publishing || JSON.stringify(draft) === lastSaved.current) return;
    const timer = setTimeout(() => {
      void persist(draft);
    }, 750);
    return () => clearTimeout(timer);
  }, [draft, persist, publishing]);
  useEffect(() => {
    function guard(event: BeforeUnloadEvent) {
      if (JSON.stringify(draft) === lastSaved.current) return;
      event.preventDefault();
    }
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [draft]);
  const update = (data: Partial<StudyDraft>) =>
    setDraft((value) => ({ ...value, ...data }));
  const blocks = draft.study.blocks;
  const updateBlocks = (next: StudyBlock[]) =>
    update({ study: { ...draft.study, blocks: next } });
  const replace = (block: StudyBlock) =>
    updateBlocks(
      blocks.map((other) => (other.id === block.id ? block : other)),
    );
  async function publish() {
    if (publishing) return;
    setPublishing(true);
    if (!(await persist(draft, true))) {
      setPublishing(false);
      return;
    }
    try {
      await json(url, {
        action: "publish",
        id: initial.id,
        base: initial.base,
        revision: revision.current,
      });
      published.current = true;
      onPublish(initial.id);
    } catch (problem) {
      setError((problem as Error).message);
      setPublishing(false);
    }
  }
  const titles = Object.fromEntries(refs.map((ref) => [ref.id, ref.title]));
  const isCurrent = JSON.stringify(draft) === savedSignature;
  return (
    <section className="p08-editor" aria-label="Editor de estudo">
      <div className="p08-editor-top">
        <button
          className="crm-secondary"
          type="button"
          disabled={publishing}
          onClick={() =>
            void persist(draft, true).then((ok) => {
              if (ok) onLeave();
            })
          }
        >
          <ArrowLeft size={17} /> Voltar aos materiais
        </button>
        <span className="p08-chip" role="status">
          {saving ? (
            "Salvando…"
          ) : isCurrent ? (
            <>
              <Check size={16} /> Rascunho salvo
            </>
          ) : (
            "Em edição"
          )}
        </span>
      </div>
      <AccentSurface tone="quiet" className="p08-editor-hero">
        <span className="p08-small-icon">
          <Layers size={26} />
        </span>
        <div>
          <h1>
            Editor de{" "}
            {draft.kind === "Formato"
              ? "formato"
              : draft.kind === "Gancho"
                ? "gancho"
                : "estudo"}
          </h1>
          <p>Organize o material em blocos para leitura e aplicação.</p>
        </div>
      </AccentSurface>
      {error && (
        <p role="alert" className="p08-panel">
          {error}
        </p>
      )}
      <fieldset disabled={publishing} className="p08-editor-grid">
        <div className="p08-editor-main">
          <section className="p08-panel p08-editor-meta">
            <label>
              Título
              <input
                maxLength={240}
                value={draft.title}
                placeholder="Digite o título do material"
                onChange={(event) => update({ title: event.target.value })}
              />
            </label>
            <div className="bc-fields">
              <label>
                Tipo
                <select
                  value={draft.kind}
                  onChange={(event) =>
                    update({ kind: event.target.value as StudyDraft["kind"] })
                  }
                >
                  {kinds.map((kind) => (
                    <option key={kind}>{kind}</option>
                  ))}
                </select>
              </label>
              <label>
                Tema
                <input
                  maxLength={100}
                  value={draft.topic}
                  onChange={(event) => update({ topic: event.target.value })}
                />
              </label>
              <label>
                Perfil
                <select
                  value={draft.profile}
                  onChange={(event) =>
                    update({
                      profile: event.target.value as StudyDraft["profile"],
                    })
                  }
                >
                  <option value="">Geral</option>
                  {profiles.map((profile) => (
                    <option key={profile}>{profile}</option>
                  ))}
                </select>
              </label>
            </div>
            <label>
              Tags <small>Separe por vírgulas</small>
              <TagEditor
                tags={draft.study.tags}
                change={(tags) => update({ study: { ...draft.study, tags } })}
              />
            </label>
          </section>
          {blocks.map((block, index) => (
            <section key={block.id} className="p08-panel p08-edit-block">
              <details open>
                <summary>
                  <FileLabel title={blockLabels[block.kind]} />
                  <ChevronDown size={17} />
                </summary>
                <div className="p08-edit-fields">
                  {block.kind !== "checklist" && (
                    <textarea
                      aria-label={blockLabels[block.kind]}
                      maxLength={8000}
                      rows={3}
                      value={block.text}
                      placeholder={
                        block.kind === "steps"
                          ? "Escreva uma etapa por linha."
                          : "Escreva o conteúdo deste bloco."
                      }
                      onChange={(event) =>
                        replace({ ...block, text: event.target.value })
                      }
                    />
                  )}
                  {block.kind === "checklist" && (
                    <>
                      {block.checks?.map((check) => (
                        <div className="p08-edit-check" key={check.id}>
                          <Check size={17} />
                          <input
                            maxLength={400}
                            aria-label="Item do checklist"
                            value={check.label}
                            onChange={(event) =>
                              replace({
                                ...block,
                                checks: block.checks?.map((item) =>
                                  item.id === check.id
                                    ? { ...item, label: event.target.value }
                                    : item,
                                ),
                              })
                            }
                          />
                          <button
                            className="icon-action"
                            type="button"
                            aria-label="Remover item do checklist"
                            onClick={() =>
                              replace({
                                ...block,
                                checks: block.checks?.filter(
                                  (item) => item.id !== check.id,
                                ),
                              })
                            }
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      ))}
                      <button
                        className="crm-secondary"
                        type="button"
                        disabled={(block.checks?.length ?? 0) >= 30}
                        onClick={() =>
                          replace({
                            ...block,
                            checks: [
                              ...(block.checks ?? []),
                              { id: crypto.randomUUID(), label: "" },
                            ],
                          })
                        }
                      >
                        <Plus size={17} /> Adicionar item
                      </button>
                    </>
                  )}
                  <details>
                    <summary>Origem e evidência</summary>
                    <div className="bc-fields">
                      <label>
                        Classificação
                        <select
                          value={block.evidence ?? ""}
                          onChange={(event) =>
                            replace({
                              ...block,
                              evidence: (event.target.value ||
                                undefined) as StudyBlock["evidence"],
                            })
                          }
                        >
                          <option value="">Selecionar</option>
                          {Object.entries(evidenceLabels).map(
                            ([value, label]) => (
                              <option key={value} value={value}>
                                {label}
                              </option>
                            ),
                          )}
                        </select>
                      </label>
                      <label>
                        Link da evidência
                        <input
                          type="url"
                          maxLength={3000}
                          value={block.url ?? ""}
                          onChange={(event) =>
                            replace({ ...block, url: event.target.value })
                          }
                        />
                      </label>
                    </div>
                  </details>
                </div>
              </details>
              <div
                className="p08-block-controls"
                role="group"
                aria-label={"Organizar " + blockLabels[block.kind]}
              >
                {[
                  [-1, "Mover para cima", ArrowUp],
                  [1, "Mover para baixo", ArrowDown],
                ].map(([delta, label, Icon]) => {
                  const Direction = Icon as typeof ArrowUp;
                  const next = index + Number(delta);
                  return (
                    <button
                      className="icon-action"
                      key={String(label)}
                      type="button"
                      aria-label={String(label)}
                      disabled={!blocks[next]}
                      onClick={() => {
                        const ordered = [...blocks];
                        [ordered[index], ordered[next]] = [
                          ordered[next],
                          ordered[index],
                        ];
                        updateBlocks(ordered);
                      }}
                    >
                      <Direction size={16} />
                    </button>
                  );
                })}
                <button
                  className="icon-action"
                  type="button"
                  aria-label="Remover bloco"
                  onClick={() =>
                    updateBlocks(
                      blocks.filter((other) => other.id !== block.id),
                    )
                  }
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </section>
          ))}
          <div className="p08-add-block">
            <select
              aria-label="Tipo de bloco"
              value={addKind}
              onChange={(event) =>
                setAddKind(event.target.value as StudyBlock["kind"])
              }
            >
              {blockKinds.map((kind) => (
                <option key={kind} value={kind}>
                  {blockLabels[kind]}
                </option>
              ))}
            </select>
            <button
              className="crm-secondary"
              type="button"
              disabled={blocks.length >= 24}
              onClick={() =>
                updateBlocks([
                  ...blocks,
                  { id: crypto.randomUUID(), kind: addKind, text: "" },
                ])
              }
            >
              <Plus size={17} /> Adicionar bloco
            </button>
          </div>
          <details className="p08-panel p08-editor-collapse">
            <summary>
              <GitFork size={21} /> Mapa mental
            </summary>
            <MapView
              study={draft.study}
              brand={brand}
              titles={titles}
              onChange={(study) => update({ study })}
            />
          </details>
          <details className="p08-panel p08-editor-collapse">
            <summary>
              <Link2 size={21} /> Materiais relacionados
            </summary>
            <ReferencePicker
              brand={brand}
              refs={refs}
              limit={30}
              label="Vincular materiais"
              onChange={(next) => {
                const filtered = next.filter((ref) => ref.id !== initial.id);
                setRefs(filtered);
                update({ related: filtered.map((ref) => ref.id) });
              }}
            />
          </details>
        </div>
        <aside className="p08-editor-rail">
          <section className="p08-panel">
            <h2>
              <Eye size={21} /> Prévia do material
            </h2>
            <div className="p08-editor-cover">
              <Layers size={30} />
              <strong>{draft.title || "Título do material"}</strong>
              <small>{draft.topic || draft.kind}</small>
            </div>
            <button
              className="crm-secondary"
              type="button"
              onClick={() => setPreview(true)}
            >
              Abrir prévia <ArrowRight size={16} />
            </button>
          </section>
          <section className="p08-panel p08-editor-source">
            <h2>
              <Link2 size={21} /> Fonte original
            </h2>
            <label>
              Link da fonte
              <input
                type="url"
                maxLength={3000}
                placeholder="https://"
                value={draft.url}
                onChange={(event) => update({ url: event.target.value })}
              />
            </label>
            {draft.project && (
              <button
                className="link-action"
                type="button"
                onClick={() => update({ project: undefined })}
              >
                Remover vínculo de projeto
              </button>
            )}
            <label>
              Autoria ou curadoria
              <input
                maxLength={240}
                value={draft.byline}
                onChange={(event) => update({ byline: event.target.value })}
              />
            </label>
          </section>
          <section className="p08-panel p08-editor-publish">
            <button
              className="crm-primary"
              type="button"
              onClick={() => void publish()}
            >
              <ArrowRight size={18} />{" "}
              {publishing ? "Publicando…" : "Publicar na Biblioteca"}
            </button>
            <button
              className="crm-secondary"
              type="button"
              onClick={() => void persist(draft, true)}
            >
              <Save size={17} /> Salvar rascunho
            </button>
          </section>
        </aside>
      </fieldset>
      {preview && (
        <div className="p08-preview-modal">
          <ProjectDialog
            title={draft.title || "Prévia do material"}
            close={() => setPreview(false)}
          >
            <StudyBlocks blocks={filledBlocks(draft.study)} kind={draft.kind} />
            {!!draft.study.map.nodes.length && (
              <MapView study={draft.study} brand={brand} titles={titles} />
            )}
          </ProjectDialog>
        </div>
      )}
    </section>
  );
}

function FileLabel({ title }: { title: string }) {
  return (
    <span>
      <span className="p08-small-icon">
        <Layers size={19} />
      </span>
      {title}
    </span>
  );
}

function TagEditor({
  tags,
  change,
}: {
  tags: string[];
  change: (tags: string[]) => void;
}) {
  const [value, setValue] = useState(tags.join(", "));
  return (
    <input
      value={value}
      maxLength={1100}
      onChange={(event) => {
        const text = event.target.value;
        setValue(text);
        change(
          [
            ...new Set(
              text
                .split(",")
                .map((tag) => tag.trim().slice(0, 64))
                .filter(Boolean),
            ),
          ].slice(0, 30),
        );
      }}
    />
  );
}
