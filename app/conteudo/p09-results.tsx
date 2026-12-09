"use client";

import { useRef, useState } from "react";
import { BarChart3, GitFork, Plus } from "lucide-react";
import { FormHeading, FormMessage, useWorkspaceDialog } from "../workspace/form-patterns";
import { dateLabel, editionFor, isPieceArchived, latest, nameUrl, today, type HubData, type Publication } from "./model";
import { comparableMeasurement, comparisonEnd, editorialObjectives, indicators, type Measurement } from "./p09-model";
import type { Open } from "./editorial";

export function MeasurementForm({ publication, save, close }: {
  publication: Publication;
  save: (values: Omit<Measurement, "id" | "version" | "at" | "author" | "publication">, id: string) => Promise<void>;
  close: () => void;
}) {
  const node = useWorkspaceDialog("#p09-measure-title");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const receipt = useRef({ body: "", id: "" });
  return <dialog ref={node} className="p09-dialog p09-drawer" aria-labelledby="p09-measure-title" onCancel={e => { e.preventDefault(); if (!busy) close(); }}>
    <FormHeading id="p09-measure-title" icon={BarChart3} title="Registrar medição" description="Vincule o indicador e sua evidência à publicação." close={close} busy={busy} />
    <form className="p09-fields" onSubmit={async e => {
      e.preventDefault();
      const fields = new FormData(e.currentTarget);
      const values = {
        indicator: String(fields.get("indicator")) as Measurement["indicator"],
        value: Number(fields.get("value")), start: String(fields.get("start")),
        end: String(fields.get("end")), source: String(fields.get("source")).trim(),
      };
      const body = JSON.stringify(values);
      if (receipt.current.body !== body) receipt.current = { body, id: crypto.randomUUID() };
      setError("");
      setBusy(true);
      try { await save(values, receipt.current.id); }
      catch (e) { setError((e as Error).message); setBusy(false); }
    }}>
      <span className="hub-tag">Publicação {publication.code}</span>
      <label>Indicador<select name="indicator">{indicators.map(indicator => <option key={indicator}>{indicator}</option>)}</select></label>
      <label>Valor<input name="value" type="number" min={0} max={999999999999} step={1} required /></label>
      <div className="p09-fields-two">
        <label>Início do período<input name="start" type="date" min={publication.published} max={today()} defaultValue={publication.published} required /></label>
        <label>Fim do período<input name="end" type="date" min={publication.published} max={today()} defaultValue={today() < comparisonEnd(publication) ? today() : comparisonEnd(publication)} required /></label>
      </div>
      <label>Evidência<textarea name="source" maxLength={3000} rows={3} placeholder="Link do relatório ou referência verificável" required /></label>
      <p className="p09-muted">As medições dos primeiros 30 dias entram no comparativo quando a janela estiver completa.</p>
      {error && <FormMessage>{error}</FormMessage>}
      <footer className="p09-dialog-actions"><button type="button" className="crm-secondary" disabled={busy} onClick={close}>Cancelar</button><button type="submit" className="crm-primary" disabled={busy}>{busy ? "Salvando…" : "Registrar medição"}</button></footer>
    </form>
  </dialog>;
}

const formatNumber = (value: number) => value.toLocaleString("pt-BR");

export function PublicationMeasurements({ data, publication, readOnly, open }: {
  data: HubData; publication: Publication; readOnly: boolean; open: Open;
}) {
  const records = latest(data.measurements || []).filter(row => row.publication === publication.id);
  return <section className="p09-panel p09-measurements">
    <header className="p09-section-heading"><h3><BarChart3 size={20} /> Métricas editoriais</h3>{!readOnly && <button type="button" className="crm-primary" onClick={() => open({ type: "measurement", pub: publication })}><Plus size={17} /> Registrar medição</button>}</header>
    {!records.length && <p>Nenhuma medição editorial para esta publicação.</p>}
    {records.map(item => <article key={item.id} className="p09-measure-row">
      <div><h4>{item.indicator} · {formatNumber(item.value)}</h4><p>{dateLabel(item.start)} a {dateLabel(item.end)} · {comparableMeasurement(item, publication) ? "Janela de 30 dias" : "Fora do comparativo de 30 dias"}</p>
        {/^https:\/\//i.test(item.source) ? <p><a href={item.source} target="_blank" rel="noreferrer">Abrir evidência</a></p> : <p className="hub-copy">{item.source}</p>}
      </div>
      {!readOnly && <button type="button" className="crm-secondary" onClick={() => open({ type: "edition", measurement: item })}><GitFork size={16} /> Criar pauta a partir do resultado</button>}
    </article>)}
  </section>;
}

export function EditorialComparisons({ data }: { data: HubData }) {
  const [indicator, setIndicator] = useState<Measurement["indicator"]>("Alcance");
  const [objective, setObjective] = useState("");
  const [format, setFormat] = useState("");
  const [channel, setChannel] = useState("");
  const all = latest(data.publications).flatMap(publication => {
    const edition = editionFor(data, publication);
    return publication.published && edition && !isPieceArchived(data, publication.piece) ? [{ publication, edition }] : [];
  });
  const selected = all.filter(({ edition }) =>
    (!objective || edition.production?.objective === objective) && (!format || edition.format === format) &&
    (!channel || edition.channel === channel));
  const records = latest(data.measurements || []);
  const comparisons = selected.flatMap(({ publication, edition }) => {
    const measurement = records.find(item => item.indicator === indicator && item.publication === publication.id &&
      today() > comparisonEnd(publication) && comparableMeasurement(item, publication));
    return measurement ? [{ publication, edition, measurement }] : [];
  }).sort((a, b) => b.measurement.value - a.measurement.value);
  const choices = (values: string[]) => [...new Set(values)].sort();
  const max = Math.max(1, ...comparisons.map(item => item.measurement.value));
  return <section className="p09-panel p09-measurements">
    <header className="p09-section-heading"><h2><BarChart3 size={20} /> Comparar desempenho</h2><span className="hub-tag">Primeiros 30 dias</span></header>
    <div className="p09-result-filters">
      <label>Indicador<select value={indicator} onChange={e => setIndicator(e.target.value as Measurement["indicator"])}>{indicators.map(item => <option key={item}>{item}</option>)}</select></label>
      <label>Objetivo<select value={objective} onChange={e => setObjective(e.target.value)}><option value="">Todos</option>{editorialObjectives.map(item => <option key={item}>{item}</option>)}</select></label>
      <label>Formato<select value={format} onChange={e => setFormat(e.target.value)}><option value="">Todos</option>{choices(all.map(item => item.edition.format)).map(item => <option key={item}>{item}</option>)}</select></label>
      <label>Canal<select value={channel} onChange={e => setChannel(e.target.value)}><option value="">Todos</option>{choices(all.map(item => item.edition.channel)).map(item => <option key={item}>{item}</option>)}</select></label>
    </div>
    <p>{selected.filter(({ publication }) => today() <= comparisonEnd(publication)).length} com janela aberta nesse recorte.</p>
    {comparisons.length ? comparisons.map(({ publication, edition, measurement }) => <div key={measurement.id} className="p09-comparison-row">
      <a href={nameUrl(data.brand.id, "resultados", publication.id)}>{edition.title}</a>
      <span>{edition.format} · {edition.production?.objective || "Objetivo não classificado"}</span>
      <progress max={max} value={measurement.value} aria-label={indicator + " de " + edition.title} /><b>{formatNumber(measurement.value)}</b>
    </div>) : <p>As medições aparecem aqui quando cobrirem os 30 dias completos após a publicação.</p>}
  </section>;
}
