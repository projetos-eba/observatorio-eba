"use client";
import { useState } from "react";
import { json, timeLabel, type Material } from "./model";
import { path, useData, type List } from "./client";
import { latest, editionFor, isPieceArchived, type HubData } from "../model";
export function Recording({
  item,
  hub,
  changed,
  readOnly = false,
}: {
  item: Material;
  hub: HubData;
  changed: () => void;
  readOnly?: boolean;
}) {
  const [variant, setVariant] = useState<"A" | "B">("A"),
    [editing, edit] = useState(false),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const script = item.script!;
  return (
    <section className="bc-form">
      <h3>Ficha de gravação</h3>
      <div className="bc-actions">
        {(["A", "B"] as const).map((x) => (
          <button
            key={x}
            className="crm-secondary"
            aria-pressed={variant === x}
            onClick={() => setVariant(x)}
          >
            Versão {x}
          </button>
        ))}
        {!readOnly && <button className="link-action" onClick={() => edit(!editing)}>
          {editing ? "Voltar à gravação" : "Editar cenas"}
        </button>}
      </div>
      <form
        className="bc-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy || readOnly) return;
          const f = new FormData(e.currentTarget);
          const experiment = Object.fromEntries(
            [
              "objective",
              "metric",
              "variable",
              "variantA",
              "variantB",
              "constants",
              "a24",
              "b24",
              "a7",
              "b7",
              "decision",
              "source",
              "publicationA",
              "publicationB",
            ].map((k) => [k, String(f.get(k) || "")]),
          );
          const scenes = editing
            ? script.scenes.map((s, i) =>
                Object.fromEntries(
                  Object.entries(s).map(([k, v]) => [
                    k,
                    k === "seconds"
                      ? f.get(i + k) === ""
                        ? null
                        : Number(f.get(i + k))
                      : String(f.get(i + k) ?? v),
                  ]),
                ),
              )
            : script.scenes;
          setBusy(true);
          try {
            await json(path(hub.brand.id), {
              id: item.id,
              title: item.title,
              kind: item.kind,
              profile: item.profile,
              note: item.note,
              url: item.url,
              byline: item.byline,
              version: item.version,
              experiment,
              script: {
                fields: editing
                  ? Object.fromEntries(
                      Object.keys(script.fields).map((k) => [
                        k,
                        String(f.get("field-" + k) || ""),
                      ]),
                    )
                  : script.fields,
                scenes,
              },
            });
            changed();
            setMessage("Roteiro salvo.");
          } catch (e) {
            setMessage((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {editing &&
          Object.entries(script.fields).map(([k, v]) => (
            <label key={k}>
              {{
                title: "Título",
                opening: "Abertura",
                shot: "Primeiro quadro",
                caption: "Legenda",
                question: "Pergunta",
                evidence: "Evidência em cena",
                turn: "Virada",
                delivery: "Entrega",
                cta: "Chamada para ação",
              }[k] || k}
              <textarea name={"field-" + k} defaultValue={v} />
            </label>
          ))}
        {script.scenes.map((s, i) => {
          const at = script.scenes
            .slice(0, i)
            .reduce((elapsed, scene) => elapsed + (scene.seconds || 0), 0);
          return (
            <article key={i} className="bc-scene">
              <b>
                {timeLabel(at)} · {s.title}
              </b>
              {editing ? (
                Object.entries(s).map(([k, v]) => (
                  <label key={k}>
                    {
                      {
                        title: "Cena",
                        seconds: "Duração em segundos",
                        speech: "Fala",
                        image: "Imagem",
                        imageA: "Plano A",
                        imageB: "Plano B",
                        overlay: "Texto",
                        audio: "Áudio",
                        assets: "Insumos",
                      }[k]
                    }
                    <input
                      name={i + k}
                      type={k === "seconds" ? "number" : "text"}
                      defaultValue={v ?? ""}
                    />
                  </label>
                ))
              ) : (
                <>
                  <p>{s.speech}</p>
                  <p>{s.image}</p>
                  <p>{variant === "A" ? s.imageA : s.imageB}</p>
                  <small>
                    {[s.overlay, s.audio, s.assets].filter(Boolean).join(" · ")}
                  </small>
                </>
              )}
            </article>
          );
        })}
        <details>
          <summary>Teste A/B e resultados</summary>
          {Object.entries({
            objective: "Hipótese",
            metric: "Métrica",
            variable: "Variável",
            variantA: "Versão A",
            variantB: "Versão B",
            constants: "O que fica igual",
          }).map(([k, v]) => (
            <label key={k}>
              {v}
              <textarea readOnly={readOnly} name={k} defaultValue={script.experiment[k] || ""} />
            </label>
          ))}
          {(["A", "B"] as const).map((v) => (
            <label key={v}>
              Publicação {v}
              <select
                disabled={readOnly}
                name={"publication" + v}
                defaultValue={script.experiment["publication" + v] || ""}
              >
                <option value="">Selecionar publicação</option>
                {latest(hub.publications)
                  .filter((p) => p.published && (!isPieceArchived(hub, p.piece) || script.experiment["publication" + v] === p.id))
                  .map((p) => (
                    <option value={p.id} key={p.id}>
                      {editionFor(hub, p)?.title} · {p.code}
                    </option>
                  ))}
              </select>
            </label>
          ))}
          {Object.entries({
            a24: "A · 24 horas",
            b24: "B · 24 horas",
            a7: "A · 7 dias",
            b7: "B · 7 dias",
            source: "Fonte da leitura",
            decision: "Decisão e próxima rodada",
          }).map(([k, v]) => (
            <label key={k}>
              {v}
              <textarea readOnly={readOnly} name={k} defaultValue={script.experiment[k] || ""} />
            </label>
          ))}
        </details>
        {!readOnly && <button className="crm-secondary" disabled={busy}>Salvar roteiro e leituras</button>}
        <p role="status">{message}</p>
      </form>
    </section>
  );
}
export function StartScript({
  item,
  brand,
  go,
}: {
  item: Material;
  brand: string;
  go: (id: string) => void;
}) {
  const formats = useData<List>(path(brand, { tipo: "Formato" }));
  const [id, set] = useState(""),
    [error, report] = useState(""),
    [busy, working] = useState(false);
  return (
    <section className="bc-form">
      <h3>Montar roteiro</h3>
      <label>
        Formato criativo
        <select value={id} onChange={(e) => set(e.target.value)}>
          <option value="">Escolher formato</option>
          {formats.data?.items.map((x) => (
            <option key={x.id} value={x.id}>
              {x.title}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="crm-secondary"
        disabled={!id || busy}
        onClick={async () => {
          working(true);
          try {
            const format = formats.data!.items.find((x) => x.id === id)!;
            const r = await json<{ id: string }>(path(brand), {
              action: "montar",
              pauta: { id: item.id, version: item.version },
              formato: { id, version: format.version },
            });
            go(r.id);
          } catch (e) {
            report((e as Error).message);
          } finally {
            working(false);
          }
        }}
      >
        Abrir roteiro neste formato
      </button>
      {(error || formats.error) && <p role="alert">{error || formats.error}</p>}
    </section>
  );
}
