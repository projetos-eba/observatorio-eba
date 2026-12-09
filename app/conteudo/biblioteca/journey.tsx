"use client";
import { useState } from "react";
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Clapperboard,
  Film,
  ListChecks,
  Lightbulb,
  Search,
  Target,
  TrendingUp,
  Zap,
} from "lucide-react";
import { nameUrl, type HubData } from "../model";
import { AccentSurface } from "../../workspace/accent-surface";
import type { Dialog } from "../forms";
import { MaterialPreview } from "./catalog";
import { path, useData, type List } from "./client";
import { libraryUrl } from "./model";

export function catalogUrl(brand: string, kind: string) {
  return libraryUrl(brand) + "&tipo=" + encodeURIComponent(kind);
}

const steps = [
  {
    title: "Escolha um assunto",
    text: "Pense em uma pergunta que seu público costuma fazer. Use os temas da Biblioteca para encontrar um ponto de partida.",
    example:
      "Uma pessoa pergunta por que recebe visitas no site, mas poucos pedidos de orçamento. Essa pergunta já pode virar uma pauta.",
    action: "Ver temas",
    kind: "Tema",
    icon: Target,
  },
  {
    title: "Salve boas referências",
    text: "Abra um vídeo, PDF ou exemplo. Se gostar da ideia, clique em Salvar para reunir até cinco materiais em Minha pauta.",
    example:
      "No vídeo F08, toque em 0:28 para ver o trecho marcado e observe como a imagem acompanha a fala.",
    action: "Ver vídeos",
    kind: "Vídeo",
    icon: Search,
  },
  {
    title: "Defina o objetivo",
    text: "Defina o que você quer que a pessoa aprenda ou faça. Essa escolha orienta a mensagem, o formato e o jeito de medir o resultado.",
    example:
      "Se a meta é gerar interesse em um serviço, mostre um benefício concreto e apresente uma prova que o público consiga conferir.",
    action: "Ver ganchos",
    kind: "Gancho",
    icon: Zap,
  },
  {
    title: "Monte a pauta e escolha a data",
    text: "Em Minha pauta, escolha Criar pauta. Dê um título, escreva o que pretende explicar e escolha um prazo. O trabalho aparece no Planejamento.",
    example:
      "Título: Por que meu site recebe visitas e poucos pedidos? Formato: vídeo. Prazo: sexta-feira.",
    action: "Abrir Planejamento",
    view: "planejamento",
    icon: CalendarDays,
  },
  {
    title: "Prepare e revise o conteúdo",
    text: "Use um roteiro com indicações de cenas e falas. Em Conteúdo, abra a pauta e acompanhe a produção, a revisão e a aprovação.",
    example:
      "O roteiro E08 mostra como testar duas versões usando a mesma fala. Compare A e B antes de gravar.",
    action: "Ver roteiros",
    kind: "Roteiro",
    icon: Clapperboard,
  },
  {
    title: "Acompanhe o resultado",
    text: "Depois de publicar, confirme o link no Hub. Use Resultados para registrar o que aconteceu e o que a equipe aprendeu.",
    example:
      "Se o objetivo era estimular pedidos de orçamento, registre os pedidos confirmados com a fonte e a data da leitura.",
    action: "Abrir Resultados",
    view: "resultados",
    icon: TrendingUp,
  },
];

const questions = [
  [
    "Posso começar por qualquer etapa?",
    "Sim. Se o assunto já está escolhido, vá direto à Biblioteca para buscar materiais ou abra o Planejamento para criar uma pauta.",
  ],
  [
    "Onde encontro os materiais que salvei?",
    "Abra Minha pauta na Biblioteca ou no Planejamento. A seleção fica neste navegador e acompanha a marca selecionada. Ao salvar a pauta, as referências passam a fazer parte da peça da equipe.",
  ],
  [
    "Como uso a inteligência artificial?",
    "Abra um material e escolha Analisar com IA, ou salve referências e selecione Combinar com IA em Minha pauta. Confira a estimativa antes de confirmar e escolha o que aplicar. Um administrador ativa OpenAI ou Claude em Integrações.",
  ],
  [
    "Como adiciono um vídeo, PDF ou link?",
    "Na Biblioteca, clique em Adicionar material. Escolha um arquivo ou cole o link. Você pode anotar o que chamou atenção e marcar a página ou o segundo que quer rever.",
  ],
];

export function CreativeStart({ hub }: { hub: HubData }) {
  const brand = hub.brand.id;
  const videos = useData<List>(path(brand, { tipo: "Vídeo" }));
  const example =
    videos.data?.items.find((item) => item.id === "F08" && item.preview) ||
    videos.data?.items.find((item) => item.preview);
  return (
    <div className="bc-home">
      <AccentSurface className="bc-home-hero" variant="wave" aria-labelledby="creative-start-title">
        <div>
          <p className="bc-tag">
            <BookOpen size={17} /> Hub de Conteúdo
          </p>
          <h1 id="creative-start-title">
            Da ideia à <em>pauta.</em>
          </h1>
          <p>
            Encontre referências, salve o que gostou e monte o próximo conteúdo
            com a equipe.
          </p>
          <div className="bc-actions">
            <a className="crm-primary" href={libraryUrl(brand)}>
              Explorar a Biblioteca <ArrowRight size={18} />
            </a>
            <a className="crm-secondary" href={nameUrl(brand, "guia")}>
              <CircleHelp size={18} /> Guia passo a passo
            </a>
          </div>
        </div>
        {example ? (
          <a className="bc-hero-example" href={libraryUrl(brand, example.id)}>
            <MaterialPreview brand={brand} item={example} />
            <span>
              <Film size={18} />
              <strong>{example.title}</strong>
              <ArrowRight size={18} />
            </span>
          </a>
        ) : (
          <div className="bc-hero-signpost" aria-hidden="true">
            <BookOpen size={64} />
            <CalendarDays size={48} />
            <Clapperboard size={40} />
          </div>
        )}
      </AccentSurface>
      <nav className="bc-start-links" aria-label="Por onde começar">
        {[
          [
            "Encontrar uma ideia",
            "Temas e perguntas do público",
            catalogUrl(brand, "Tema"),
            Target,
          ],
          [
            "Ver exemplos prontos",
            "Vídeos, PDFs e formatos",
            libraryUrl(brand),
            Film,
          ],
          [
            "Organizar as datas",
            "Grade mensal da equipe",
            nameUrl(brand, "planejamento"),
            CalendarDays,
          ],
          [
            "Preparar a gravação",
            "Roteiros com falas e cenas",
            catalogUrl(brand, "Roteiro"),
            Clapperboard,
          ],
        ].map(([title, text, href, Icon]) => {
          const Glyph = Icon as typeof Film;
          return (
            <a href={String(href)} key={String(title)}>
              <Glyph size={24} />
              <span>
                <strong>{String(title)}</strong>
                <small>{String(text)}</small>
              </span>
              <ArrowRight size={18} />
            </a>
          );
        })}
      </nav>
    </div>
  );
}

const guideChecks = [
  ["Escolhi uma pergunta ou tema relevante.", "Sei para quem vou escrever.", "Consigo explicar o assunto em uma frase."],
  ["Encontrei uma referência útil.", "Conferi a origem.", "Salvei o material em Minha pauta."],
  ["Sei o que quero que a pessoa faça após ver o conteúdo.", "O objetivo é específico e pode ser observado.", "O objetivo conversa com a meta da marca."],
  ["Escolhi um formato adequado à ideia.", "Defini prazo e responsável.", "As referências estão na pauta."],
  ["Organizei o conteúdo em cenas ou blocos.", "Revisei a legenda e o CTA.", "Conferi os ativos e o uso da marca."],
  ["Revisei a edição junto à equipe.", "Tenho evidência da publicação.", "Sei quando e como medir o resultado."],
];
const initialGuideStep = (done: number[]) => {
  const first = guideChecks.findIndex((checks, index) => !checks.every((_, item) => done.includes(index * 3 + item)));
  return first < 0 ? guideChecks.length - 1 : first;
};

export function CreativeGuide({ hub, open, saveProgress }: {
  hub: HubData; open: (d: Dialog) => void; saveProgress: (done: number[]) => Promise<void>;
}) {
  const [done, setDone] = useState(hub.guideProgress || []);
  const [step, setStep] = useState(() => initialGuideStep(hub.guideProgress || []));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const { id: brand } = hub.brand;
  const current = steps[step];
  const Icon = current.icon;
  const completed = (index: number) => guideChecks[index].every((_, item) => done.includes(index * 3 + item));
  const count = guideChecks.filter((_, index) => completed(index)).length;
  async function toggle(item: number, checked: boolean) {
    if (saving) return;
    setSaving(true);
    setError("");
    const next = checked ? [...done, item] : done.filter(id => id !== item);
    try { await saveProgress(next); setDone(next); }
    catch (e) { setError((e as Error).message); }
    finally { setSaving(false); }
  }
  return <div className="p09-guide p09-fields">
    <section className="p09-panel p09-guide-progress" aria-label="Progresso do guia">
      <div><h2><Target size={20} /> Onde estou?</h2><p>Etapa {step + 1} de {steps.length} no guia de criação.</p></div>
      <div className="p09-guide-dots" aria-hidden="true">{steps.map((entry, index) => <span key={entry.title} data-current={index === step || undefined} data-complete={completed(index) || undefined}>{completed(index) ? <Check size={15} /> : index + 1}</span>)}</div>
      <strong><small>Progresso</small>{Math.round(count * 100 / steps.length)}%</strong>
    </section>
    <div className="p09-guide-grid">
      <nav className="p09-panel p09-guide-nav" aria-label="Etapas do guia">
        {steps.map((entry, index) => {
          const StepIcon = entry.icon;
          return <button type="button" key={entry.title} aria-current={index === step ? "step" : undefined} onClick={() => setStep(index)}
            data-complete={completed(index) || undefined}>
            <span>{completed(index) ? <Check size={15} /> : index + 1}</span><StepIcon size={20} />
            <b>{entry.title}</b>
          </button>;
        })}
      </nav>
      <section className="p09-panel p09-guide-current" aria-labelledby="guide-current">
        <header className="p09-section-heading"><h2 id="guide-current" aria-live="polite"><span className="p09-view-icon"><Icon size={23} /></span>{current.title}</h2><span className="hub-tag">Etapa {step + 1} de {steps.length}</span></header>
        <p>{current.text}</p>
        <div className="p09-example"><h3><Lightbulb size={21} /> Exemplo prático</h3><p>{current.example}</p></div>
        <fieldset disabled={saving} className="p09-guide-checks">
          <legend><ListChecks size={20} /> Checklist da etapa</legend>
          {guideChecks[step].map((label, index) => <label className="p09-check" key={label}>
            <input type="checkbox" checked={done.includes(step * 3 + index)} onChange={e => void toggle(step * 3 + index, e.target.checked)} />
            {label}
          </label>)}
        </fieldset>
        {error && <p role="alert">{error}</p>}
        {step === 2 || step === 3 ? <button type="button" className="crm-primary" onClick={() => open({ type: "edition" })}>Ir para criação da pauta <ArrowRight size={19} /></button>
          : <a className="crm-primary" href={step === 4 ? nameUrl(brand, "editorial") : current.kind ? catalogUrl(brand, current.kind) : nameUrl(brand, current.view!)}>{step === 4 ? "Abrir produção" : current.action} <ArrowRight size={19} /></a>}
        <div className="p09-guide-switch">
          <button type="button" className="crm-secondary" disabled={!step} onClick={() => setStep(step - 1)}><ChevronLeft size={17} /> Voltar</button>
          {step < steps.length - 1 && <button type="button" className="crm-secondary" onClick={() => setStep(step + 1)}>Próximo passo <ChevronRight size={17} /></button>}
        </div>
      </section>
    </div>
    <section className="p09-panel p09-guide-faq"><h2><CircleHelp size={21} /> Perguntas frequentes</h2>{questions.map(([title, answer]) => <details key={title}><summary>{title}</summary><p>{answer}</p></details>)}</section>
  </div>;
}
