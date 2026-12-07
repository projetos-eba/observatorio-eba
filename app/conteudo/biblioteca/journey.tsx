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
  Search,
  Target,
  TrendingUp,
  Zap,
} from "lucide-react";
import { nameUrl, type HubData } from "../model";
import { AccentSurface, accentWaves } from "../../workspace/accent-surface";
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
    title: "Escreva a primeira frase",
    text: "A primeira frase, chamada de gancho, ajuda a pessoa a entender por que vale continuar assistindo. Adapte um exemplo à sua maneira.",
    example:
      "“Seu site recebe visitas, mas quase ninguém pede orçamento? Veja o que conferir primeiro.”",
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
      <AccentSurface className="bc-home-hero" artwork={accentWaves} aria-labelledby="creative-start-title">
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

export function CreativeGuide({
  hub,
  open,
}: {
  hub: HubData;
  open: (d: Dialog) => void;
}) {
  const [step, setStep] = useState(0);
  const brand = hub.brand.id;
  const current = steps[step],
    Icon = current.icon;
  return (
    <div className="bc-guide">
      <div className="bc-guide-layout">
        <nav className="bc-guide-nav" aria-label="Etapas do guia">
          {steps.map((entry, i) => (
            <button
              className="crm-secondary"
              key={entry.title}
              aria-current={step === i ? "step" : undefined}
              onClick={() => setStep(i)}
            >
              <span>{i + 1}</span>
              {entry.title}
            </button>
          ))}
        </nav>
        <section
          className="bc-guide-step" data-eba-surface="soft-light"
          aria-labelledby="guide-current"
        >
          <p className="bc-tag">
            <Icon size={21} /> Passo {step + 1} de {steps.length}
          </p>
          <h2 id="guide-current" aria-live="polite">
            {current.title}
          </h2>
          <p>{current.text}</p>
          <div className="bc-guide-example">
            <ListChecks size={24} />
            <div>
              <h3>Exemplo prático</h3>
              <p>{current.example}</p>
            </div>
          </div>
          <div className="bc-actions">
            <a
              className="crm-primary"
              href={
                current.kind
                  ? catalogUrl(brand, current.kind)
                  : nameUrl(brand, current.view!)
              }
            >
              {current.action} <ArrowRight size={18} />
            </a>
            {step === 1 && brand === "eba" && (
              <a
                className="crm-secondary"
                href={libraryUrl(brand, "F08") + "&segundo=28"}
              >
                Abrir exemplo em 0:28
              </a>
            )}
            {step === 3 && (
              <button
                className="crm-secondary"
                onClick={() => open({ type: "edition" })}
              >
                Criar uma pauta agora
              </button>
            )}
          </div>
          <div className="bc-guide-controls">
            <button
              className="crm-secondary"
              disabled={!step}
              onClick={() => setStep(step - 1)}
            >
              <ChevronLeft size={18} /> Voltar
            </button>
            {step < steps.length - 1 ? (
              <button
                className="crm-secondary"
                onClick={() => setStep(step + 1)}
              >
                Próximo passo <ChevronRight size={18} />
              </button>
            ) : (
              <a className="crm-secondary" href={libraryUrl(brand)}>
                <Check size={18} /> Ir à Biblioteca
              </a>
            )}
          </div>
        </section>
      </div>
      <section className="bc-faq hub-panel">
        <h2>
          <CircleHelp size={21} /> Perguntas frequentes
        </h2>
        {questions.map(([title, answer]) => (
          <details key={title}>
            <summary>{title}</summary>
            <p>{answer}</p>
          </details>
        ))}
      </section>
    </div>
  );
}
