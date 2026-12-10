/* eslint-disable @next/next/no-html-link-for-pages -- Use native navigation for the Cloudflare Pages build. */
"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  BookOpen, BriefcaseBusiness, ChartNoAxesCombined, ChevronDown, ClipboardList, FlaskConical, Handshake,
  FileText, House, Inbox, Layers3, Menu, PanelLeft, Plug, Radar, Settings2, Target, Trash2, UsersRound, Video,
} from "lucide-react";

import { CaptureButton } from "./capture";
import { CommandButton } from "./command";
import { WorkspaceAlerts, usePreferences } from "../configuracoes/workspace-tools";
import "../configuracoes/p14.css";
import "./design-system.css";

// Use document navigation because Vinext client transitions fail in the Pages build.
const groups = [
  { label: "Meu espaço", links: [
    { title: "Hoje", href: "/?vista=hoje", icon: House },
    { title: "Caixa de entrada", href: "/caixa-de-entrada", icon: Inbox },
    { title: "Anotações", href: "/anotacoes", icon: FileText },
    { title: "Projetos", href: "/projetos", icon: Layers3 },
  ] },
  { label: "Negócios", links: [
    { title: "CRM comercial", href: "/crm", icon: Handshake },
    { title: "Clientes", href: "/carteira?vista=contas", icon: UsersRound },
  ] },
  { label: "Operação", links: [
    { title: "Hub de Conteúdo", href: "/conteudo", icon: Video },
    { title: "Execução", href: "/execucao", icon: ClipboardList },
    { title: "Performance", href: "/performance", icon: ChartNoAxesCombined },
  ] },
];
const resourceLinks = [
  { title: "Radar de novidades", href: "/radar", icon: Radar },
  { title: "Comparativo", href: "/radar?vista=comparativo", icon: ChartNoAxesCombined },
  { title: "Memória de experimentos", href: "/experimentos", icon: FlaskConical },
  { title: "Banco de insights", href: "/radar?vista=insights", icon: Target },
];

export function WorkspaceBrand() {
  return <a href="/?vista=hoje" className="hub-brand" aria-label="HUB EBA, Hoje">
    <Layers3 size={31} aria-hidden="true" />
    <span><b>HUB EBA</b><small>Seu segundo cérebro</small></span>
  </a>;
}

export function WorkspaceNavigation({ current, canTrash, children }: { current: string; canTrash?: boolean; children?: ReactNode }) {
  return <nav className="hub-navigation" aria-label="Navegação principal">
    {groups.map(({ label, links }) => <div className="hub-nav-group" key={label}>
      <p>{label}</p>
      {links.map(({ title, href, icon: Icon }) => {
        const active = current === href.split("?")[0];
        return <div key={href}>
          <a href={href} aria-current={active ? (children ? "location" : "page") : undefined}><Icon size={19} aria-hidden="true" />{title}</a>
          {active && children && <div className="hub-nav-sub">{children}</div>}
        </div>;
      })}
    </div>)}
    <p>Conhecimento</p>
    <a href="/conteudo?vista=biblioteca"><BookOpen size={19} aria-hidden="true" />Biblioteca</a>
    <details open={resourceLinks.some(({ href }) => href === current)}>
      <summary><Radar size={19} aria-hidden="true" />Inteligência <ChevronDown size={15} aria-hidden="true" /></summary>
      <div className="hub-nav-sub">
        {resourceLinks.map(({ title, href, icon: Icon }) => <a key={href} href={href} aria-current={current === href ? "page" : undefined}>
          <Icon size={17} aria-hidden="true" />{title}
        </a>)}
      </div>
    </details>
    <div className="hub-nav-end">
      <p>Configurações</p>
      <a href="/integracoes" aria-current={current === "/integracoes" ? "page" : undefined}><Plug size={19} aria-hidden="true" />Integrações</a>
      <a href="/configuracoes" aria-current={current === "/configuracoes" ? "page" : undefined}><Settings2 size={19} aria-hidden="true" />Preferências e equipe</a>
      {canTrash && <a href="/lixeira" aria-current={current === "/lixeira" ? "page" : undefined}><Trash2 size={19} aria-hidden="true" />Lixeira</a>}
    </div>
  </nav>;
}

export function WorkspaceMobileNavigation({ current, canTrash, children }: { current: string; canTrash?: boolean; children?: ReactNode }) {
  return <details className="hub-mobile-navigation">
    <summary aria-label="Menu do HUB"><Menu size={20} aria-hidden="true" /></summary>
    <WorkspaceNavigation current={current} canTrash={canTrash}>{children}</WorkspaceNavigation>
  </details>;
}

export function WorkspaceShell({ current, name, title: pageTitle, canTrash, subsections, recordFocus, children }: {
  current: string;
  title?: string;
  subsections?: ReactNode;
  name?: string;
  canTrash?: boolean;
  recordFocus?: boolean;
  children: ReactNode;
}) {
  const [menu, setMenu] = useState(false);
  const preferences=usePreferences();
  const navigationId = useId();
  const navigation = useRef<HTMLElement>(null);
  const menuToggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (menu) navigation.current?.querySelector<HTMLElement>("nav a")?.focus();
  }, [menu]);
  const title = pageTitle || (current === "/" ? "Hoje" : current === "/crm" ? "CRM comercial" : "Clientes");
  const initials = name?.split("@")[0].split(/[ ._-]+/).map((word) => word[0]).slice(0, 2).join("").toUpperCase();
  return <div className="crm-space eba-operation" data-record-focus={recordFocus || undefined} data-today={current === "/" || undefined} onKeyDown={(event) => {
    if (menu && event.key === "Escape" && !event.defaultPrevented) {
      setMenu(false);
      menuToggle.current?.focus();
    }
  }}>
    <a className="skip" href="#workspace-main" onClick={() => setMenu(false)}>Ir ao conteúdo</a>
    <aside id={navigationId} ref={navigation} className={menu ? "crm-side hub-sidebar menu-visible" : "crm-side hub-sidebar"}>
      <WorkspaceBrand />
      <WorkspaceNavigation current={current} canTrash={canTrash}>{subsections}</WorkspaceNavigation>
    </aside>
    <div className="crm-main">
      <header className="crm-bar workspace-bar">
        <div className="workspace-crumb">
          <button type="button" className="workspace-menu icon-action" ref={menuToggle} aria-expanded={menu} aria-controls={navigationId} aria-label={menu ? "Fechar navegação" : "Abrir navegação"} onClick={() => setMenu(!menu)}><Menu size={20} aria-hidden="true" /></button>
          <PanelLeft className="workspace-panel-icon" size={17} aria-hidden="true" />
          {current === "/carteira" ? <a className="workspace-crumb-parent" href="/carteira?vista=contas">Clientes</a> : <span className="workspace-crumb-parent">HUB EBA</span>}<span aria-hidden="true">/</span><b>{title}</b>
        </div>
        <CommandButton />
        {current === "/" && <span className="today-workspace"><BriefcaseBusiness size={20} aria-hidden="true" /><span><small>Workspace</small><b>EBA Growth</b></span></span>}
        <CaptureButton />
        <WorkspaceAlerts value={preferences}/>
        {initials && <span className="workspace-avatar" title={name} aria-label={name}>{initials}</span>}
      </header>
      <main className="crm-inner workspace-inner" id="workspace-main" data-density={preferences.density==="Compacta"?"compact":undefined}>{children}</main>
    </div>
  </div>;
}
