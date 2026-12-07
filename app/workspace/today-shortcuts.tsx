"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ChevronLeft, ChevronRight, LayoutGrid } from "lucide-react";
import Image from "next/image";

const shortcuts = [
  {
    label: "Nova oportunidade",
    description: "Registre e comece a acompanhar uma nova oportunidade de negócio.",
    href: "/crm?acao=nova",
    art: "/atalhos/nova-oportunidade.webp",
  },
  {
    label: "Abrir execução",
    description: "Acesse suas tarefas em execução e acompanhe o progresso.",
    href: "/execucao",
    art: "/atalhos/execucao.webp",
  },
  {
    label: "Abrir carteira",
    description: "Acesse e gerencie suas carteiras de clientes.",
    href: "/carteira?vista=contas",
    art: "/atalhos/carteira.webp",
  },
  {
    label: "Abrir conteúdo",
    description: "Acesse e edite materiais, aulas e outros conteúdos da sua biblioteca.",
    href: "/conteudo",
    art: "/atalhos/conteudo.webp",
  },
  {
    label: "Abrir biblioteca",
    description: "Acesse seus materiais, estudos e conteúdos organizados.",
    href: "/conteudo?vista=biblioteca",
    art: "/atalhos/biblioteca.webp",
  },
];
const initialIndex = 2;
const mobileLayout = "(max-width: 780px)";

function centerCard(track: HTMLUListElement, index: number, smooth = false) {
  const item = track.children.item(index);
  if (!(item instanceof HTMLElement)) return;
  const left = item.offsetLeft - (track.clientWidth - item.offsetWidth) / 2;
  track.scrollTo({ left, behavior: smooth && !matchMedia("(prefers-reduced-motion: reduce)").matches ? "smooth" : "instant" });
}

export function TodayShortcuts() {
  const list = useRef<HTMLUListElement>(null);
  const [active, setActive] = useState(initialIndex);

  useEffect(() => {
    const track = list.current;
    if (!track) return;
    const layout = matchMedia(mobileLayout);
    const align = () => {
      if (layout.matches) centerCard(track, initialIndex);
    };
    align();
    layout.addEventListener("change", align);
    return () => layout.removeEventListener("change", align);
  }, []);

  function updateActive(track: HTMLUListElement) {
    const center = track.scrollLeft + track.clientWidth / 2;
    let closest = 0;
    let shortest = Infinity;
    Array.from(track.children).forEach((item, index) => {
      if (!(item instanceof HTMLElement)) return;
      const distance = Math.abs(center - (item.offsetLeft + item.offsetWidth / 2));
      if (distance < shortest) {
        shortest = distance;
        closest = index;
      }
    });
    setActive(closest);
  }

  function step(delta: number) {
    const target = active + delta;
    if (list.current && target >= 0 && target < shortcuts.length) centerCard(list.current, target, true);
  }

  function handleArrow(event: KeyboardEvent<HTMLAnchorElement>, index: number) {
    if (!matchMedia(mobileLayout).matches || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;
    const next = index + (event.key === "ArrowLeft" ? -1 : 1);
    const link = list.current?.children.item(next)?.querySelector("a");
    if (link) {
      event.preventDefault();
      link.focus({ preventScroll: true });
    }
  }

  return <nav className="today-shortcuts" aria-label="Atalhos rápidos">
    <div className="today-shortcut-heading">
      <LayoutGrid size={21} aria-hidden="true" /><b>Atalhos rápidos</b>
      <div className="today-shortcut-controls">
        <button type="button" aria-label="Atalho anterior" aria-disabled={active === 0} onClick={() => step(-1)}><ChevronLeft size={19} aria-hidden="true" /></button>
        <span aria-hidden="true">{active + 1}/{shortcuts.length}</span>
        <button type="button" aria-label="Próximo atalho" aria-disabled={active === shortcuts.length - 1} onClick={() => step(1)}><ChevronRight size={19} aria-hidden="true" /></button>
        <span className="sr-only" aria-live="polite">{active + 1} de {shortcuts.length} · {shortcuts[active].label}</span>
      </div>
    </div>
    <ul className="today-shortcut-deck" ref={list} onScroll={(event) => updateActive(event.currentTarget)}>
      {shortcuts.map(({ label, description, href, art }, index) =>
        <li key={href} data-position={index === active ? "center" : index < active ? "left" : "right"}>
          <a href={href} aria-describedby={`today-shortcut-description-${index}`} onKeyDown={(event) => handleArrow(event, index)} onFocus={(event) => {
            if (list.current && matchMedia(mobileLayout).matches && event.currentTarget.matches(":focus-visible")) centerCard(list.current, index);
          }}>
            <span className="sr-only today-shortcut-label">{label}</span>
            <Image className="today-shortcut-art" src={art} alt="" fill unoptimized style={{ objectFit: "contain" }} />
          </a>
          <span className="sr-only" id={`today-shortcut-description-${index}`}>{description}</span>
        </li>)}
    </ul>
  </nav>;
}
