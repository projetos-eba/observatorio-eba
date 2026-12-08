"use client";

import {
  BookOpen,
  Check,
  FileText,
  Film,
  Layers,
  Link2,
  Search,
  Upload,
  Zap,
} from "lucide-react";
import { useDeferredValue, useState, type FormEvent } from "react";
import { AccentSurface } from "../../workspace/accent-surface";
import { writeWorkspace } from "../../workspace/http";
import { ReferencePicker } from "./picker";
import {
  json,
  kinds,
  profiles,
  studyTopics,
  type Material,
  type MaterialKind,
  type Selection,
} from "./model";
import { path, uploadFile, useData } from "./client";
import { template, type DraftRecord } from "./study";
import { studyPath } from "./study-reader";
import type { Asset } from "../model";

const tiles = [
  ["Artigo", "Link ou texto", Link2],
  ["PDF", "PDF", FileText],
  ["Vídeo", "Vídeo", Film],
  ["Estudo", "Estudo", BookOpen],
  ["Gancho", "Gancho", Zap],
  ["Formato", "Formato", Layers],
] as const;
const structured = (kind: MaterialKind) =>
  kind === "Estudo" || kind === "Gancho" || kind === "Formato";

export async function linkProject(
  brand: string,
  id: string,
  project: string,
  command: string,
) {
  return writeWorkspace(
    "/api/contexto",
    {
      project,
      record: { kind: "material", scope: brand, id },
      linked: true,
      revision: 0,
      command,
    },
    "O material foi salvo. O vínculo com o projeto pode ser concluído no Espaço de contexto.",
    "PUT",
  );
}

export function MaterialForm({
  brand,
  item,
  asset,
  onSaved,
  onDraft,
  cancel,
  onBusy,
}: {
  brand: string;
  item?: Material;
  asset?: Asset;
  onSaved: (id: string) => void;
  onDraft?: (draft: DraftRecord) => void;
  cancel: () => void;
  onBusy?: (busy: boolean) => void;
}) {
  const [file, setFile] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [percent, setPercent] = useState(0);
  const [kind, setKind] = useState<MaterialKind>(
    item?.kind ?? (asset ? "Ativo" : "Artigo"),
  );
  const [term, setTerm] = useState("");
  const [project, setProject] = useState<{ id: string; title: string }>();
  const query = useDeferredValue(term);
  const projects = useData<{ projects: { id: string; title: string }[] }>(
    query.trim().length >= 2 && !project && !item
      ? "/api/projetos?" +
          new URLSearchParams({ q: query, status: "Todos os ativos" })
      : "",
  );
  const [related, setRelated] = useState<Selection>(() =>
    (item?.related ?? []).map((id) => ({
      id,
      title: id,
      version: 1,
      profile: "",
      kind: "Estudo",
    })),
  );
  const [id] = useState(() => item?.id ?? crypto.randomUUID());
  const [savedId, setSavedId] = useState("");
  const [projectCommand] = useState(() => crypto.randomUUID());

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const get = (name: string) => String(form.get(name) ?? "").trim();
    setBusy(true);
    onBusy?.(true);
    setError("");
    try {
      if (savedId) {
        if (project)
          await linkProject(brand, savedId, project.id, projectCommand);
        onSaved(savedId);
        return;
      }
      const url = get("url"),
        note = get("note");
      const title =
        get("title") ||
        file?.name ||
        asset?.title ||
        (url ? new URL(url).hostname : "");
      if (!title && (!structured(kind) || !onDraft))
        throw Error("Informe um título, arquivo ou link.");
      const tags = [
        ...new Set(
          get("tags")
            .split(",")
            .map((tag) => tag.trim().slice(0, 64))
            .filter(Boolean),
        ),
      ].slice(0, 30);
      const profile = get("profile") as DraftRecord["data"]["profile"];
      const refs = related.map((ref) => ref.id).filter((ref) => ref !== id);
      const topic = get("topic"),
        byline = get("byline");
      if (!item && !asset && !file && structured(kind) && onDraft) {
        const data = {
          title,
          kind,
          profile,
          byline,
          topic,
          url,
          related: refs,
          project: project?.id,
          study: {
            tags,
            blocks: template(kind).map((block) =>
              block.kind === "summary" ? { ...block, text: note } : block,
            ),
            map: { nodes: [], edges: [] },
            nodeDetails: {},
          },
        };
        const result = await json<{ revision: number }>(studyPath(brand), {
          action: "draft",
          id,
          base: 0,
          revision: 0,
          data,
        });
        onDraft({ id, base: 0, revision: result.revision, data });
        return;
      }
      const chosenKind: MaterialKind = file
        ? file.name.toLowerCase().endsWith(".pdf")
          ? "PDF"
          : "Vídeo"
        : asset
          ? "Ativo"
          : kind === "Artigo" &&
              url &&
              /(^|\.)(youtu\.be|youtube\.com|instagram\.com|tiktok\.com|facebook\.com)$/.test(
                new URL(url).hostname,
              )
            ? "Link social"
            : kind;
      const appendSegment = get("segment")
        ? {
            text: get("segment"),
            ...(get("second") ? { second: Number(get("second")) } : {}),
            ...(get("page") ? { page: Number(get("page")) } : {}),
          }
        : undefined;
      const upload = file
        ? await uploadFile(brand, file, setPercent)
        : undefined;
      const result = await json<{ id: string }>(path(brand), {
        id,
        version: item?.version ?? 0,
        title,
        kind: chosenKind,
        profile,
        byline,
        topic,
        url,
        note,
        tags,
        appendSegment,
        related: refs,
        ...(upload ? { upload } : {}),
        ...(asset ? { asset: { id: asset.id, version: asset.version } } : {}),
      });
      setSavedId(result.id);
      if (project)
        await linkProject(brand, result.id, project.id, projectCommand);
      onSaved(result.id);
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      setBusy(false);
      onBusy?.(false);
    }
  }
  const ActiveIcon = tiles.find((tile) => tile[0] === kind)?.[2] ?? Layers;
  return (
    <form className="p08-intake" onSubmit={save}>
      <div className="p08-intake-grid">
        <div className="p08-intake-fields">
          {!item && !asset && (
            <fieldset className="p08-type-fieldset">
              <legend>Tipo de material</legend>
              <div className="p08-type-grid">
                {tiles.map(([value, label, Icon]) => (
                  <button
                    className="p08-type-card"
                    type="button"
                    key={value}
                    aria-pressed={kind === value}
                    onClick={() => {
                      setKind(value);
                      setFile(undefined);
                    }}
                  >
                    <Icon size={23} /> {label}
                    {kind === value && (
                      <Check className="p08-type-selected" size={14} />
                    )}
                  </button>
                ))}
              </div>
              <details className="p08-more-options">
                <summary>Outros tipos</summary>
                <label>
                  Tipo de material
                  <select
                    value={kind}
                    onChange={(event) => {
                      setKind(event.target.value as MaterialKind);
                      setFile(undefined);
                    }}
                  >
                    {kinds.map((value) => (
                      <option key={value}>{value}</option>
                    ))}
                  </select>
                </label>
              </details>
            </fieldset>
          )}
          <div className="p08-source-choices">
            <label>
              Fonte do material
              <input
                type="url"
                name="url"
                placeholder="Cole o link aqui (https://…)"
                defaultValue={item?.url ?? asset?.url}
              />
            </label>
            {!asset && (!structured(kind) || !!item) && (
              <label className="p08-file">
                <Upload size={18} /> {file?.name ?? "Enviar arquivo"}
                <input
                  aria-label="Enviar arquivo PDF, MP4 ou MOV"
                  type="file"
                  accept={
                    kind === "PDF"
                      ? ".pdf"
                      : kind === "Vídeo"
                        ? ".mp4,.mov"
                        : ".pdf,.mp4,.mov"
                  }
                  key={kind}
                  onChange={(event) => setFile(event.target.files?.[0])}
                />
              </label>
            )}
          </div>
          <label>
            Título
            <input
              name="title"
              maxLength={240}
              placeholder={file?.name ?? "Dê um título claro ao material"}
              defaultValue={item?.title ?? asset?.title}
            />
          </label>
          <label>
            {kind === "Artigo" ? "Texto ou descrição" : "Descrição curta"}
            <textarea
              name="note"
              maxLength={kind === "Artigo" ? 64000 : 8000}
              rows={3}
              defaultValue={item?.note}
            />
          </label>
          <div className="bc-fields">
            <label>
              Tema
              <input
                name="topic"
                list={"p08-themes-" + id}
                maxLength={100}
                defaultValue={item?.topic}
                placeholder="Selecione ou digite um tema"
              />
              <datalist id={"p08-themes-" + id}>
                {studyTopics.map((topic) => (
                  <option key={topic} value={topic} />
                ))}
              </datalist>
            </label>
            <label>
              Perfil
              <select name="profile" defaultValue={item?.profile ?? ""}>
                <option value="">Geral</option>
                {profiles.map((profile) => (
                  <option key={profile}>{profile}</option>
                ))}
              </select>
            </label>
          </div>
          <label>
            Tags <small>Separe por vírgulas</small>
            <input
              name="tags"
              maxLength={1100}
              defaultValue={(item?.tags ?? []).join(", ")}
              placeholder="Conteúdo, estratégia…"
            />
          </label>
          {!item && (
            <div className="p08-project-select">
              <label>
                <span>
                  <Search size={17} aria-hidden="true" /> Vincular a um projeto{" "}
                  <small>Opcional</small>
                </span>
                <input
                  type="search"
                  value={project?.title ?? term}
                  placeholder="Busque um projeto"
                  onChange={(event) => {
                    setProject(undefined);
                    setTerm(event.target.value);
                  }}
                />
              </label>
              {project && (
                <button
                  type="button"
                  className="link-action"
                  onClick={() => {
                    setProject(undefined);
                    setTerm("");
                  }}
                >
                  Retirar projeto selecionado
                </button>
              )}
              {query === term &&
                !project &&
                projects.data?.projects.map((option) => (
                  <button
                    type="button"
                    className="crm-secondary"
                    key={option.id}
                    onClick={() => setProject(option)}
                  >
                    {option.title}
                  </button>
                ))}
              {projects.error && <p role="alert">{projects.error}</p>}
            </div>
          )}
          <details className="p08-more-options">
            <summary>Autoria e referências</summary>
            <label>
              Autoria
              <input
                name="byline"
                maxLength={240}
                defaultValue={item?.byline}
              />
            </label>
            <ReferencePicker
              brand={brand}
              refs={related}
              onChange={setRelated}
              limit={100}
              label="Materiais relacionados"
            />
            {item && (
              <>
                <label>
                  Trecho
                  <textarea name="segment" maxLength={8000} />
                </label>
                <div className="bc-fields">
                  <label>
                    Segundo do vídeo
                    <input name="second" type="number" min="0" max="3600" />
                  </label>
                  <label>
                    Página do PDF
                    <input name="page" type="number" min="1" max="200" />
                  </label>
                </div>
              </>
            )}
          </details>
        </div>
        <AccentSurface variant="wave" className="p08-intake-aside">
          <div className="p08-icon-stack">
            <ActiveIcon size={43} />
          </div>
          <h3>
            {!item && structured(kind) && !file
              ? "Rascunho de " + kind.toLowerCase()
              : "Material da Biblioteca"}
          </h3>
          <ul>
            <li>
              <Check size={17} /> {kind}
            </li>
            <li>
              <Check size={17} /> Fonte e identificação
            </li>
            <li>
              <Check size={17} /> Tema, tags e vínculos informados
            </li>
          </ul>
        </AccentSurface>
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="p08-intake-actions">
        <button
          className="crm-secondary"
          type="button"
          disabled={busy}
          onClick={savedId ? () => onSaved(savedId) : cancel}
        >
          {savedId ? "Abrir material" : "Cancelar"}
        </button>
        <button className="crm-primary" disabled={busy}>
          {busy
            ? file
              ? "Enviando " + percent + "%"
              : "Salvando…"
            : savedId
              ? "Tentar vincular novamente"
              : !item && !asset && !file && structured(kind)
                ? "Criar rascunho"
                : "Salvar material"}
        </button>
      </div>
    </form>
  );
}
