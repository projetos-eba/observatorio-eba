"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, BookOpen, CalendarPlus, Check,
  ChevronLeft, ChevronRight, ClipboardCheck, Clapperboard, Crown, Eye, FileText,
  Image, Layers, Lightbulb, ListChecks, Play, Plus, Send, Sprout, Target, Trash2, Video,
} from "lucide-react";
import { TemplateApply } from "../configuracoes/template-apply";
import { AccentSurface } from "../workspace/accent-surface";
import { FormHeading, FormMessage, FormSteps, SelectionCards, useWorkspaceDialog } from "../workspace/form-patterns";
import { ReferencePicker } from "./biblioteca/picker";
import { libraryUrl } from "./biblioteca/model";
import {
  activeAssets, assetEligible, canReadAssetVersion, channels, dateLabel, downloadUrl, editionFor,
  latest, nameUrl, outcomes, pico, suggestion, type Asset, type Edition, type HubData, type Piece,
} from "./model";
import {
  editorialFormats, editorialPriorities, emptyProduction, productionTemplates, qualityChecks,
  timedFormat, type DraftFields, type EditorialDraft, type Production,
} from "./p09-model";
import type { Dialog } from "./forms";

const steps = ["Objetivo e formato", "Ideia e contexto", "Organização", "Revisão"];
const objectiveCards = [
  { value: "Autoridade", label: "Gerar autoridade", description: "Demonstre experiência e reforce a confiança.", icon: Crown },
  { value: "Conexão", label: "Criar conexão", description: "Aproxime a marca de quem já acompanha.", icon: Sprout },
  { value: "Alcance", label: "Ampliar alcance", description: "Apresente a marca para novas pessoas.", icon: Target },
  { value: "Conversão", label: "Gerar conversão", description: "Incentive uma ação concreta do público.", icon: Send },
];
const formatsWithIcons = {
  Reel: Clapperboard, Carrossel: Layers, Stories: Image, "Vídeo curto": Video, Vídeo: Video,
  Artigo: FileText, Post: Image, Anúncio: Target, "E-mail": Send, Roteiro: FileText,
};
const sectionGuidance = [
  { title: "Como escolher", detail: "Pense na ação que você quer estimular. Depois escolha o formato que transmite a mensagem com mais clareza.", example: "Autoridade · Carrossel com três passos para organizar uma pauta editorial." },
  { title: "Como estruturar", detail: "Explique a ideia em uma frase. Use um exemplo ou estudo da Biblioteca para sustentar a mensagem.", example: "Mostre um calendário editorial e explique o que mudou na rotina da equipe." },
  { title: "Como organizar", detail: "Escolha quem vai conduzir a peça e combine o prazo. Vincule apenas os ativos que a equipe poderá usar.", example: "Responsável da produção, prazo de revisão e checklist da marca." },
  { title: "Antes de concluir", detail: "Confira o objetivo, o formato e os vínculos. O roteiro e a prévia estarão disponíveis na ficha de produção.", example: "A pauta aparece com o mesmo ID no calendário, na lista e no Kanban." },
];

type EditionDialog = Extract<Dialog, { type: "edition" }>;
export type EditorialCommand = (change: Record<string, unknown>, id: string) => Promise<{ version: number }>;

function initialFields(data: HubData, dialog: EditionDialog): DraftFields {
  if (dialog.draft) {
    const fields = dialog.draft.fields;
    if (!dialog.seed) return fields;
    const library = [...new Map([...fields.library, ...dialog.seed.refs].map(item => [item.id, item])).values()].slice(0, 20);
    return { ...fields, library, proposalOrigin: dialog.seed.origin || fields.proposalOrigin };
  }
  const idea = dialog.reuse && suggestion(data, dialog.reuse);
  const origin = dialog.measurement && data.publications.find(p => p.id === dialog.measurement?.publication);
  const fromMeasurement = origin ? editionFor(data, origin) : undefined;
  const source = dialog.edit || (idea ? idea.edition : undefined) || fromMeasurement;
  const proposal = dialog.seed?.proposal;
  const decision = data.references.find(item => item.kind === "PICO" && item.id === dialog.decision);
  const context = decision?.context && [decision.title, decision.context.step, decision.context.evidence].filter(Boolean).join("\n");

  const refs = new Map([...(source?.library || []), ...(dialog.seed?.refs || [])].map(row => [row.id, row]));
  return {
    title: dialog.edit?.title || proposal?.title || (source ? ("Reaproveitar · " + source.title).slice(0, 240) : decision?.context?.step?.slice(0, 240) || ""),
    brief: source?.brief || (proposal ? [proposal.angle, proposal.audience, proposal.hook, proposal.demonstration, proposal.cta].filter(Boolean).join("\n").slice(0, 6000) : context?.slice(0, 6000) || ""),
    plan: source?.plan || proposal?.metric || "",
    goal: source?.goal || "Editorial",
    stage: source?.stage || data.references.find(row => row.id === dialog.decision)?.stage || "Posicionar",
    decision: dialog.decision || source?.decision || "",
    radar: source?.radar || "",
    channel: (idea ? idea.channel : undefined) || source?.channel || "Instagram",
    format: (idea ? idea.format : undefined) || source?.format || "",
    due: dialog.due || dialog.edit?.due || "",
    owner: dialog.edit?.owner || data.me,
    assets: (idea ? idea.assets : []).map(({ id, version }) => ({ id, version })).concat(dialog.edit?.assets || []),
    library: [...refs.values()].slice(0, 20),
    proposalOrigin: dialog.seed?.origin || source?.proposalOrigin,
    production: dialog.edit?.production || { ...emptyProduction, objective: source?.production?.objective || (source && source.goal !== "Editorial" ? "Conversão" : "") },
    reuse: dialog.reuse?.id || "",
    measurement: dialog.measurement?.id || "",
  };
}

const templateSections = {
  "Em branco": [],
  "Roteiro de vídeo": ["Gancho", "Desenvolvimento", "CTA"],
  "Carrossel didático": ["Capa", "Ideia principal", "Exemplo", "Próxima ação"],
  Artigo: ["Introdução", "Desenvolvimento", "Conclusão"],
};

function useDraftSave(
  base: number, draft: EditorialDraft | undefined, target: string | undefined,
  fields: DraftFields, step: number, command: EditorialCommand,
) {
  const [id] = useState(() => draft?.id || target || crypto.randomUUID());
  const revision = useRef(draft?.version || 0);
  const payload = JSON.stringify({ fields, step });
  const original = draft ? JSON.stringify({ fields: draft.fields, step: draft.step }) : "";
  const saved = useRef(original);
  const [confirmed, setConfirmed] = useState(original);
  const dirty = useRef(false);
  const serial = useRef<Promise<unknown>>(Promise.resolve());
  const receipt = useRef({ body: "", id: "" });
  const [status, setStatus] = useState(draft ? "Rascunho salvo" : "");
  const [error, setError] = useState("");

  function persist(next = payload) {
    dirty.current = true;
    const save = serial.current.catch(() => {}).then(async () => {
      if (saved.current === next && (!draft || draft.base === base || receipt.current.body)) return revision.current;
      setStatus("Salvando…");
      setError("");
      const change = { kind: "editorialDraft", draft: id, revision: revision.current, base, ...JSON.parse(next) };
      const body = JSON.stringify(change);
      if (receipt.current.body !== body) receipt.current = { body, id: crypto.randomUUID() };
      try {
        const response = await command(change, receipt.current.id);
        revision.current = response.version;
        saved.current = next;
        setConfirmed(next);
        setStatus("Rascunho salvo");
        return response.version;
      } catch (error) {
        setStatus("");
        setError((error as Error).message);
        throw error;
      }
    });
    serial.current = save;
    return save;
  }

  const persistRef = useRef(persist);
  useEffect(() => { persistRef.current = persist; });
  useEffect(() => {
    if (!dirty.current || saved.current === payload) return;
    const timer = window.setTimeout(() => { void persistRef.current(payload).catch(() => {}); }, 650);
    return () => window.clearTimeout(timer);
  }, [payload]);

  const feedback = status === "Rascunho salvo" && confirmed !== payload ? "Alterações pendentes" : status;
  return { id, edited: () => dirty.current, markEdited: () => { dirty.current = true; }, status: feedback, error, persist };
}

export function EditorialWorkspace({ data, dialog, command, close, complete }: {
  data: HubData;
  dialog: EditionDialog;
  command: EditorialCommand;
  close: () => void;
  complete: (id: string) => void;
}) {
  const ref = useWorkspaceDialog("#p09-editor-title");
  const [fields, setFields] = useState(() => initialFields(data, dialog));
  const [step, setStep] = useState(dialog.draft?.step || 0);
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState("");
  const [acceptedBase, setAcceptedBase] = useState(false);
  const mode = dialog.mode || (dialog.edit ? "production" : "brief");
  const editing = mode === "production" && !!dialog.edit;
  const obsolete = !!(dialog.draft && dialog.edit && dialog.draft.base !== dialog.edit.version);
  const base = dialog.edit?.version ?? dialog.draft?.base ?? 0;
  const draft = useDraftSave(base, dialog.draft, dialog.edit?.id, fields, step, command);
  const completionReceipt = useRef({ body: "", id: "" });
  const dateChoice = useId();
  const title = editing ? "Editor de conteúdo" : dialog.draft || dialog.edit ? "Retomar pauta" : "Nova pauta";
  const guidance = sectionGuidance[step];
  const piece = dialog.edit && data.pieces.find(row => row.id === dialog.edit?.id);
  const saveAndExit = async () => {
    if (busy) return;
    if (obsolete && !acceptedBase) { close(); return; }
    if (!draft.edited() && !dialog.draft && !fields.title && !fields.due && !fields.library.length) { close(); return; }
    setBusy(true);
    try { await draft.persist(); close(); } catch { setBusy(false); }
  };
  function update(patch: Partial<DraftFields>) {
    setLocalError("");
    draft.markEdited();
    setFields(previous => ({ ...previous, ...patch }));
  }
  function setProduction(patch: Partial<Production>) {
    update({ production: { ...fields.production, ...patch } });
  }
  function setTemplate(template: Production["template"]) {
    const old = fields.production.blocks;
    setProduction({
      template,
      blocks: [...old, ...templateSections[template].filter(title => !old.some(block => block.title === title))
        .map(title => ({ id: crypto.randomUUID(), title, text: "" }))].slice(0, 40),
    });
  }
  const validate = (stage: number) => {
    if (stage === 0 && (!fields.production.objective || !fields.format)) return "Escolha o objetivo e o formato.";
    if (stage === 1 && (!fields.title.trim() || !fields.brief.trim())) return "Informe o título e a ideia principal.";
    if (stage === 2 && (!fields.due || !fields.owner)) return "Escolha prazo e responsável.";
    return "";
  };
  async function move(next: number) {
    const message = next > step ? validate(step) : "";
    if (message) { setLocalError(message); return; }
    setBusy(true);
    setStep(next);
    setLocalError("");
    try { await draft.persist(JSON.stringify({ fields, step: next })); } catch { /* The active step retains the draft and save feedback. */ }
    finally { setBusy(false); ref.current?.querySelector<HTMLElement>("#p09-step-title")?.focus(); }
  }
  async function finish(sendForReview = false) {
    const message = [0, 1, 2].map(validate).find(Boolean);
    if (message) { setLocalError(message); return; }
    setBusy(true);
    setLocalError("");
    try {
      const revision = await draft.persist();
      const { library, plan, ...edition } = fields;
      const change = {
        kind: "edition", draft: { id: draft.id, revision }, sendForReview,
        edition: {
          ...edition, id: dialog.edit?.id || "", library: library.map(({ id, version }) => ({ id, version })),
          plan: plan.trim() || fields.production.objective,
        },
      };
      const body = JSON.stringify(change);
      if (completionReceipt.current.body !== body) completionReceipt.current = { body, id: crypto.randomUUID() };
      await command(change, completionReceipt.current.id);
      complete(draft.id);
    } catch (error) {
      setLocalError((error as Error).message);
      setBusy(false);
    }
  }

  const usableAssets = activeAssets(data).filter(asset => assetEligible(asset, fields.channel));
  function toggleAsset(asset: Asset, selected: boolean) {
    const rest = fields.assets.filter(pointer => pointer.id !== asset.id);
    update({ assets: selected ? [...rest, { id: asset.id, version: asset.version }] : rest });
  }

  const ideaFields = <div className="p09-fields">
    {!dialog.edit && !dialog.draft && <TemplateApply kind="piece" disabled={!!fields.brief.trim()} apply={model=>update({brief:model.description})}/>}
    <label>Título da pauta<input value={fields.title} maxLength={240} onChange={e => update({ title: e.target.value })} placeholder="Ex.: Como planejar conteúdo em menos tempo" /></label>
    <label>Ideia principal<textarea value={fields.brief} maxLength={6000} rows={4} onChange={e => update({ brief: e.target.value })} placeholder="O que a audiência precisa entender ou fazer?" /></label>
    <label>Estrutura inicial<select value={fields.production.template} onChange={e => setTemplate(e.target.value as Production["template"])}>{productionTemplates.map(template => <option key={template}>{template}</option>)}</select></label>
    <ReferencePicker brand={data.brand.id} refs={fields.library} onChange={library => update({ library })} />
    {(fields.reuse || fields.measurement) && <p className="p09-muted">Este rascunho guarda a publicação de origem.</p>}
  </div>;
  const organization = <div className="p09-fields">
    <div className="p09-fields-two">
      <label htmlFor={dateChoice}>Prazo da pauta<input id={dateChoice} type="date" value={fields.due} onChange={e => update({ due: e.target.value })} /></label>
      <label>Responsável<select value={fields.owner} onChange={e => update({ owner: e.target.value })}>{data.members.map(member => <option key={member.id} value={member.id}>{member.name}</option>)}</select></label>
    </div>
    <label>Checklist de produção <small>Um item por linha</small><textarea rows={3} value={fields.production.checklist.join("\n")} onChange={e => setProduction({ checklist: e.target.value.split("\n").slice(0, 30).map(x => x.slice(0, 240)) })} /></label>
    <details className="p09-disclosure" open={fields.assets.length > 0 || undefined}>
      <summary>Ativos da marca{fields.assets.length ? " · " + fields.assets.length : ""}</summary>
      {!usableAssets.length && <p>Nenhum ativo aprovado para este canal.</p>}
      {usableAssets.map(asset => <label className="p09-check" key={asset.id}><input type="checkbox" checked={fields.assets.some(row => row.id === asset.id && row.version === asset.version)} onChange={e => toggleAsset(asset, e.target.checked)} />{asset.title} · v{asset.version}</label>)}
      {fields.assets.filter(pointer => !usableAssets.some(asset => asset.id === pointer.id && asset.version === pointer.version)).map(pointer =>
        <div className="p09-invalid-asset" key={pointer.id}><span>{data.assets.find(a => a.id === pointer.id && a.version === pointer.version)?.title || "Ativo indisponível"} · v{pointer.version}</span>
          <button type="button" className="crm-secondary" onClick={() => update({ assets: fields.assets.filter(asset => asset.id !== pointer.id) })}>Remover</button></div>)}
    </details>
    <details className="p09-disclosure">
      <summary>Plano de medição e contexto</summary>
      <label>Resultado comercial<select value={fields.goal} onChange={e => update({ goal: e.target.value as DraftFields["goal"] })}><option>Editorial</option>{outcomes.map(goal => <option key={goal}>{goal}</option>)}</select></label>
      <label>Plano de medição<textarea rows={2} value={fields.plan} maxLength={6000} onChange={e => update({ plan: e.target.value })} /></label>
      <label>Etapa PICO<select value={fields.stage} onChange={e => update({ stage: e.target.value as DraftFields["stage"] })}>{pico.map(stage => <option key={stage}>{stage}</option>)}</select></label>
      {data.references.some(row => row.kind === "PICO") && <label>Decisão relacionada<select value={fields.decision} onChange={e => update({ decision: e.target.value })}><option value="">Sem decisão</option>{data.references.filter(row => row.kind === "PICO").map(row => <option value={row.id} key={row.id}>{row.title}</option>)}</select></label>}
    </details>
  </div>;
  const objective = <div className="p09-fields">
    <SelectionCards legend="Qual é o objetivo desta pauta?" value={fields.production.objective} items={objectiveCards}
      onChange={value => setProduction({ objective: value as Production["objective"] })} />
    <fieldset className="p09-priorities"><legend>Prioridade</legend>{editorialPriorities.map(priority => <label key={priority}><input type="radio" name="editorial-priority" checked={fields.production.priority === priority} onChange={() => setProduction({ priority })} />{priority}</label>)}</fieldset>
    <label>Canal<select value={fields.channel} onChange={e => {
      const channel = e.target.value as DraftFields["channel"];
      const format = fields.format && editorialFormats(channel).includes(fields.format) ? fields.format : "";
      update({ channel, format, production: { ...fields.production, seconds: timedFormat(format) ? fields.production.seconds : null } });
    }}>{channels.map(channel => <option key={channel}>{channel}</option>)}</select></label>
    <SelectionCards compact legend="Formato do conteúdo" value={fields.format}
      items={editorialFormats(fields.channel, dialog.edit?.channel === fields.channel ? dialog.edit.format : undefined).map(format => ({ value: format, label: format, icon: formatsWithIcons[format] }))}
      onChange={value => update({ format: value as DraftFields["format"], production: { ...fields.production, seconds: timedFormat(value) ? fields.production.seconds : null } })} />
    {timedFormat(fields.format) && <div className="p09-fields-two">
      <label>Duração aproximada<input type="range" min={1} max={3600} step={1} value={fields.production.seconds ?? 30} onChange={e => setProduction({ seconds: Number(e.target.value) })} /></label>
      <label>Segundos<input type="number" min={1} max={3600} value={fields.production.seconds ?? ""} placeholder="Opcional" onChange={e => setProduction({ seconds: e.target.value ? Number(e.target.value) : null })} /></label>
    </div>}
  </div>;

  return <dialog ref={ref} className="p09-dialog" aria-labelledby="p09-editor-title" onCancel={e => { e.preventDefault(); void saveAndExit(); }}>
    <AccentSurface variant="wave" className="p09-dialog-heading">
      <FormHeading id="p09-editor-title" icon={editing ? Clapperboard : CalendarPlus} title={title}
        description={editing ? "Prepare o conteúdo e a revisão da pauta." : "Defina o que vai produzir e organize a próxima entrega."}
        close={() => void saveAndExit()} busy={busy} />
    </AccentSurface>
    <div className="p09-dialog-inner">
      <p className="p09-save-state" role="status">{draft.status && <><Check size={15} />{draft.status}</>}</p>
      {!editing && <FormSteps title="Etapas da nova pauta" steps={steps} current={step} />}
      {obsolete && !acceptedBase && <div className="p09-example" role="status">
        <p>A pauta ganhou uma edição depois deste rascunho. Seu texto está preservado.</p>
        <p>Edição atual v{dialog.edit?.version} · rascunho baseado em v{dialog.draft?.base}.</p>
        <button type="button" className="crm-secondary" onClick={() => setAcceptedBase(true)}>Revisar rascunho sobre a edição atual</button>
      </div>}
      <fieldset className="p09-work-grid" disabled={obsolete && !acceptedBase}>
        <section className="p09-panel p09-edit-main">
          <h3 id="p09-step-title" tabIndex={-1}>{editing ? fields.title || "Conteúdo da pauta" : steps[step]}</h3>
          {editing ? <>
            <BlockEditor production={fields.production} change={setProduction} format={fields.format} />
            <details className="p09-disclosure"><summary>Objetivo, ideia e organização</summary>{objective}{ideaFields}{organization}</details>
          </> : step === 0 ? objective : step === 1 ? ideaFields : step === 2 ? organization : (
            <dl className="p09-review-summary">
              <dt>Pauta</dt><dd>{fields.title}</dd>
              <dt>Objetivo</dt><dd>{fields.production.objective}</dd>
              <dt>Canal e formato</dt><dd>{fields.channel} · {fields.format}</dd>
              <dt>Prazo</dt><dd>{fields.due && dateLabel(fields.due)}</dd>
              <dt>Ideia</dt><dd>{fields.brief}</dd>
              <dt>Referências</dt><dd>{fields.library.map(row => row.title).join(", ") || "Sem referências"}</dd>
            </dl>
          )}
        </section>
        <aside className="p09-panel p09-guidance">
          {editing ? <>
            <h3><Eye size={20} /> Prévia de trabalho</h3>
            <MediaPreview data={data} format={fields.format} title={fields.title} production={fields.production} assets={fields.assets} />
            <h4><ClipboardCheck size={18} /> Checklist antes de publicar</h4>
            {qualityChecks.map(check => <label className="p09-check" key={check}><input type="checkbox" checked={fields.production.quality.includes(check)} onChange={e => setProduction({ quality: e.target.checked ? [...fields.production.quality, check] : fields.production.quality.filter(item => item !== check) })} />{check}</label>)}
          </> : <>
            <h3><Lightbulb size={22} /> {guidance.title}</h3>
            <p>{guidance.detail}</p>
            <div className="p09-example"><h4><Target size={17} /> Exemplo prático</h4><p>{guidance.example}</p></div>
            <a className="link-action" href={nameUrl(data.brand.id, "guia")} target="_blank" rel="noreferrer"><BookOpen size={16} /> Abrir guia</a>
          </>}
        </aside>
      </fieldset>
      {(localError || draft.error) && <FormMessage>{localError || draft.error}</FormMessage>}
    </div>
      <footer className="p09-dialog-actions p09-sticky-actions">
        <button type="button" className="crm-secondary" disabled={busy} onClick={() => void saveAndExit()}>Salvar e sair</button>
        <div className="hub-actions">
          {!editing && step > 0 && <button type="button" className="crm-secondary" disabled={busy} onClick={() => void move(step - 1)}><ArrowLeft size={16} /> Voltar</button>}
          {editing ? <>
            <button type="button" className={piece?.status === "Produção" ? "crm-secondary" : "crm-primary"} disabled={busy || obsolete && !acceptedBase} onClick={() => void finish()}>Salvar edição</button>
            {piece?.status === "Produção" && <button type="button" className="crm-primary" disabled={busy || obsolete && !acceptedBase} onClick={() => void finish(true)}>Enviar para revisão <Send size={16} /></button>}
          </> : step < steps.length - 1
            ? <button type="button" className="crm-primary" disabled={busy} onClick={() => void move(step + 1)}>Continuar <ArrowRight size={17} /></button>
            : <button type="button" className="crm-primary" disabled={busy || obsolete && !acceptedBase} onClick={() => void finish()}>{dialog.edit ? "Salvar pauta" : "Criar pauta"} <Check size={17} /></button>}
        </div>
      </footer>
  </dialog>;
}

function BlockEditor({ production, change, format }: { production: Production; change: (patch: Partial<Production>) => void; format: string }) {
  const noun = format === "Carrossel" ? "slide" : timedFormat(format) ? "cena" : "bloco";
  function move(index: number, by: number) {
    const blocks = [...production.blocks];
    [blocks[index + by], blocks[index]] = [blocks[index], blocks[index + by]];
    change({ blocks });
  }
  const edit = (id: string, patch: { title?: string; text?: string }) =>
    change({ blocks: production.blocks.map(block => block.id === id ? { ...block, ...patch } : block) });

  return <div className="p09-fields p09-blocks">
    {production.blocks.map((block, index) => <section className="p09-block" key={block.id}>
      <div className="p09-block-head">
        <b>{index + 1}. {noun}</b>
        <div className="hub-actions">
          <button type="button" className="hub-icon-button" aria-label={`Mover ${noun} ${index + 1} para cima`} disabled={!index} onClick={() => move(index, -1)}><ArrowUp size={17} /></button>
          <button type="button" className="hub-icon-button" aria-label={`Mover ${noun} ${index + 1} para baixo`} disabled={index === production.blocks.length - 1} onClick={() => move(index, 1)}><ArrowDown size={17} /></button>
          <button type="button" className="hub-icon-button" aria-label={`Remover ${noun} ${index + 1}`} onClick={() => change({ blocks: production.blocks.filter(row => row.id !== block.id) })}><Trash2 size={17} /></button>
        </div>
      </div>
      <label>Título<input value={block.title} maxLength={240} onChange={e => edit(block.id, { title: e.target.value })} /></label>
      <label>Conteúdo<textarea rows={3} maxLength={1600} value={block.text} onChange={e => edit(block.id, { text: e.target.value })} /></label>
    </section>)}
    <button type="button" className="crm-secondary" disabled={production.blocks.length >= 40} onClick={() => change({ blocks: [...production.blocks, { id: crypto.randomUUID(), title: "", text: "" }] })}><Plus size={16} /> Adicionar {noun}</button>
    <label>Legenda<textarea rows={3} value={production.caption} maxLength={6000} onChange={e => change({ caption: e.target.value })} /></label>
  </div>;
}

export function MediaPreview({ data, format, title, production, assets, historical = false, selected, onSelect }: {
  data: HubData; format: string; title: string; production: Production; assets: Edition["assets"]; historical?: boolean; selected?: number; onSelect?: (index: number) => void;
}) {
  const [cursor, setCursor] = useState(0);
  const blocks = production.blocks;
  const index = Math.min(selected ?? cursor, Math.max(0, blocks.length - 1));
  const navigate = onSelect || setCursor;
  const block = blocks[index];
  const media = assets.flatMap(pointer => {
    const asset = data.assets.find(row => row.id === pointer.id && row.version === pointer.version);
    return asset && canReadAssetVersion(data, asset, historical) && asset.file ? [asset] : [];
  });
  const isVideo = timedFormat(format);
  const video = isVideo && media.find(asset => asset.file?.type.startsWith("video/"));
  const images = media.filter(asset => asset.file?.type.startsWith("image/"));
  const image = images[index] || images[0];
  return <div className="p09-media">
    <div className={isVideo ? "p09-preview creative-phone" : "p09-preview"}>
      {video ? <video controls playsInline preload="metadata" src={downloadUrl(data.brand.id, video)} aria-label={video.title} /> : <>
        {image && <img src={downloadUrl(data.brand.id, image)} alt={image.title} />}
        <div className="p09-preview-text">
          {isVideo ? <Play size={23} aria-hidden /> : <Layers size={23} aria-hidden />}
          <strong>{block?.title || title || "Título da pauta"}</strong>
          {block?.text && <p>{block.text}</p>}
          {!image && isVideo && <span>Prévia do roteiro · sem vídeo vinculado</span>}
        </div>
      </>}
    </div>
    {blocks.length > 1 && <nav className="p09-slide-nav" aria-label="Percorrer conteúdo">
      <button type="button" className="hub-icon-button" aria-label="Anterior" disabled={!index} onClick={() => navigate(index - 1)}><ChevronLeft size={20} /></button>
      <span aria-live="polite">{index + 1} / {blocks.length}</span>
      <button type="button" className="hub-icon-button" aria-label="Próximo" disabled={index + 1 === blocks.length} onClick={() => navigate(index + 1)}><ChevronRight size={20} /></button>
    </nav>}
  </div>;
}

export function EditionPreview({ data, piece, edition, readOnly, open }: {
  data: HubData; piece: Piece; edition: Edition; readOnly: boolean; open: (dialog: Dialog) => void;
}) {
  const [compare, setCompare] = useState(0);
  const [slide, setSlide] = useState(0);
  const past = data.editions.filter(item => item.id === piece.id && item.version < edition.version);
  const before = past.find(item => item.version === compare);
  const production = edition.production || emptyProduction;
  const notes = latest(data.feedback).filter(item => item.piece === piece.id && item.edition === edition.version);
  const previewId = "p09-preview-edition";
  return <section className="p09-panel p09-review" id={previewId} aria-labelledby="p09-preview-heading">
    <header className="p09-section-heading"><h3 id="p09-preview-heading"><Eye size={22} /> Prévia e aprovação</h3><span className="hub-tag">v{edition.version} · {edition.format}</span></header>
    <div className="p09-review-grid">
      <MediaPreview data={data} format={edition.format} title={edition.title} production={production} assets={edition.assets} historical selected={slide} onSelect={setSlide} />
      <div className="p09-fields">
        {edition.format === "Carrossel" && production.blocks.length > 0 && <ol className="p09-slide-list">{production.blocks.map((block, index) => <li key={block.id}><button type="button" aria-pressed={index === slide} onClick={() => setSlide(index)}><span>{index + 1}</span><b>{block.title || "Slide " + (index + 1)}</b></button></li>)}</ol>}
        <section className="p09-panel"><h4><FileText size={18} /> Legenda</h4><p className="hub-copy">{production.caption || "Sem legenda nesta edição."}</p></section>
        <p className="p09-preview-meta"><span className="hub-tag">{edition.channel}</span>{production.objective && <span className="hub-tag">{production.objective}</span>}<span className="hub-tag">{edition.format}</span></p>
        {!!past.length && <label>Comparar com uma versão anterior<select value={compare} onChange={e => setCompare(Number(e.target.value))}><option value={0}>Selecione a edição</option>{past.map(item => <option key={item.version} value={item.version}>v{item.version} · {item.title}</option>)}</select></label>}
      </div>
    </div>
    {before && <div className="p09-comparison">
      {[before, edition].map(item => <section key={item.version} className="p09-panel">
        <h4>v{item.version} · {item.title}</h4>
        <p className="hub-copy">{item.brief}</p>
        {item.production?.blocks.map(block => <div key={block.id}><b>{block.title}</b><p className="hub-copy">{block.text}</p></div>)}
        {item.production?.caption && <p className="hub-copy">{item.production.caption}</p>}
      </section>)}
    </div>}
    <div className="p09-comparison">
      <section className="p09-panel">
        <h4><FileText size={18} /> Notas da revisão</h4>
        {!notes.length && <p>Nenhum comentário nesta edição.</p>}
        {notes.map(item => <p key={item.id} className="hub-copy"><b>{item.kind}</b> · {item.note || item.proof}</p>)}
      </section>
      <section className="p09-panel">
        <h4><ListChecks size={18} /> Checklist antes de publicar</h4>
        {qualityChecks.map(check => <p className="p09-quality-row" key={check}>{production.quality.includes(check) ? <Check size={17} /> : <span className="p09-empty-check" />}<span>{check}<span className="sr-only">{production.quality.includes(check) ? " verificado" : " pendente"}</span></span></p>)}
      </section>
    </div>
    {!readOnly && <div className="hub-actions p09-review-actions">
      {piece.status === "Revisão" && <>
        <button type="button" className="crm-secondary" onClick={() => open({ type: "workflow", piece, action: "Solicitar ajustes" })}>Solicitar ajuste</button>
        <button type="button" className="crm-primary" onClick={() => open({ type: "workflow", piece, action: "Aprovar" })}><Check size={17} /> Aprovar</button>
      </>}
      <button type="button" className="crm-secondary" onClick={() => open({ type: "edition", edit: edition, mode: "production" })}>Abrir no editor</button>
      <button type="button" className="crm-secondary" onClick={() => open({ type: "workflow", piece, action: "Comentar" })}>Comentar</button>
    </div>}
    {edition.library?.length ? <details className="p09-disclosure"><summary>Referências da edição</summary>{edition.library.map(item => <p key={item.id}><a href={libraryUrl(data.brand.id, item.id, item.version)}>{item.title} · v{item.version}</a></p>)}</details> : null}
  </section>;
}
