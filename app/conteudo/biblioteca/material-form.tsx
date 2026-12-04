"use client";
import { ReferencePicker } from "./picker";
import type { Selection } from "./model";
import { useState, type FormEvent } from "react";
import {
  json,
  kinds,
  profiles,
  type Material,
  type MaterialKind,
} from "./model";
import { path, uploadFile } from "./client";
import type { Asset } from "../model";
export function MaterialForm({
  brand,
  item,
  asset,
  onSaved,
  cancel,
}: {
  brand: string;
  item?: Material;
  asset?: Asset;
  onSaved: (id: string) => void;
  cancel: () => void;
}) {
  const [file, setFile] = useState<File>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [percent, setPercent] = useState(0);
  const [related, setRelated] = useState<Selection>(() =>
    (item?.related || []).map((id) => ({
      id,
      title: id,
      version: 1,
      profile: "",
      kind: "Estudo",
    })),
  );
  const [id] = useState(() => item?.id || crypto.randomUUID());
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = new FormData(e.currentTarget),
      get = (k: string) => String(form.get(k) || "").trim();
    setBusy(true);
    setError("");
    try {
      const url = get("url"),
        note = get("note");
      const kind: MaterialKind = file
        ? file.name.toLowerCase().endsWith(".pdf")
          ? "PDF"
          : "Vídeo"
        : asset
          ? "Ativo"
          : get("kind") === "Artigo" &&
              url &&
              /(^|\.)(youtu\.be|youtube\.com|instagram\.com|tiktok\.com|facebook\.com)$/.test(
                new URL(url).hostname,
              )
            ? "Link social"
            : (get("kind") as MaterialKind);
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
      const title =
        get("title") ||
        file?.name ||
        asset?.title ||
        (url ? new URL(url).hostname : "");
      if (!title) throw Error("Informe um título, arquivo ou link.");
      const result = await json<{ id: string }>(path(brand), {
        id,
        version: item?.version || 0,
        title,
        kind,
        profile: get("profile"),
        byline: get("byline"),
        url,
        note,
        appendSegment,
        related: related.map((x) => x.id).filter((x) => x !== id),
        ...(upload ? { upload } : {}),
        ...(asset ? { asset: { id: asset.id, version: asset.version } } : {}),
      });
      onSaved(result.id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="bc-form hub-panel" onSubmit={save}>
      <h2>
        {item
          ? "Editar material"
          : asset
            ? "Usar ativo como referência"
            : "Adicionar material"}
      </h2>
      <div className="bc-fields">
        <label>
          Arquivo · PDF, MP4 ou MOV
          <input
            type="file"
            disabled={!!asset}
            accept=".pdf,.mp4,.mov"
            onChange={(e) => setFile(e.target.files?.[0])}
          />
        </label>
        <label>
          Link de origem
          <input
            type="url"
            name="url"
            placeholder="https://"
            defaultValue={item?.url || asset?.url}
          />
        </label>
        <label>
          Título
          <input
            name="title"
            maxLength={240}
            placeholder={file?.name || "Título do material"}
            defaultValue={item?.title || asset?.title}
          />
        </label>
        <label>
          Tipo
          <select name="kind" defaultValue={item?.kind || "Artigo"}>
            {kinds.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label>
          Perfil
          <select name="profile" defaultValue={item?.profile || ""}>
            <option value="">Todos os perfis</option>
            {profiles.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label>
          Autoria
          <input name="byline" maxLength={240} defaultValue={item?.byline} />
        </label>
      </div>
      <label>
        O que chamou sua atenção?
        <textarea name="note" rows={4} defaultValue={item?.note} />
      </label>
      <details>
        <summary>Relacionar a outros materiais</summary>
        <ReferencePicker
          brand={brand}
          refs={related}
          onChange={setRelated}
          limit={100}
          label="Conexões editoriais"
        />
      </details>
      <details>
        <summary>Marcar trecho ou colar transcrição</summary>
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
      </details>
      <div className="bc-actions">
        <button className="crm-primary" disabled={busy}>
          {busy
            ? file
              ? "Enviando " + percent + "%"
              : "Salvando…"
            : "Salvar material"}
        </button>
        <button
          className="crm-secondary"
          type="button"
          disabled={busy}
          onClick={cancel}
        >
          Cancelar
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
