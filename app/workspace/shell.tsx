/* eslint-disable @next/next/no-html-link-for-pages -- Use native navigation for the Cloudflare Pages build. */
"use client";

import { useState, type ReactNode } from "react";
import {
  BookOpen, ChartNoAxesCombined, FlaskConical, Layers, LayoutGrid, Menu,
  PanelLeft, Plug, Plus, Target, Trash2, UserRound,
} from "lucide-react";

import { CommandButton } from "./command";

// Use document navigation because Vinext client transitions fail in the Pages build.
const links = [
  { label: "Workspace", items: [
    { title: "Visão geral", href: "/", icon: LayoutGrid },
    { title: "CRM comercial", href: "/crm", icon: UserRound },
    { title: "Clientes", href: "/carteira?vista=contas", icon: Layers },
    { title: "Hub de Conteúdo", href: "/conteudo", icon: BookOpen },
    { title: "Execução", href: "/execucao", icon: Layers },
    { title: "Performance", href: "/performance", icon: ChartNoAxesCombined },
  ] },
  { label: "Inteligência", items: [
    { title: "Radar de novidades", href: "/radar/fontes", icon: Target },
    { title: "Comparativo", href: "/radar#compare", icon: ChartNoAxesCombined },
    { title: "Memória de experimentos", href: "/experimentos", icon: FlaskConical },
    { title: "Banco de insights", href: "/radar#insights", icon: Layers },
  ] },
];

export function WorkspaceShell({ current, name, create, title: pageTitle, canTrash, children }: {
  current: "/" | "/crm" | "/carteira" | "/radar/fontes" | "/execucao" | "/performance" | "/experimentos" | "/lixeira";
  title?: string;
  name?: string;
  create?: () => void;
  canTrash?: boolean;
  children: ReactNode;
}) {
  const [menu, setMenu] = useState(false);
  const title = pageTitle || (current === "/" ? "Visão geral" : current === "/crm" ? "CRM comercial" : "Clientes");
  const initials = name?.split("@")[0].split(/[ ._-]+/).map((word) => word[0]).slice(0, 2).join("").toUpperCase();
  return <div className="crm-space eba-operation">
    <a className="skip" href="#workspace-main">Ir ao conteúdo</a>
    <aside id="workspace-navigation" className={menu ? "crm-side menu-visible" : "crm-side"}>
      <a href="/" className="brand-link" aria-label="EBA Growth, visão geral">
        <span className="brand"><span className="brand-eba">eba<span>.</span></span><i /><span className="brand-growth">GROWTH</span></span>
      </a>
      <nav aria-label="Navegação principal">
        {links.map(({ label, items }) => <div className="workspace-nav-group" key={label}>
          <h2 className="eyebrow">{label}</h2>
          {items.map(({ title, href, icon: Icon }) => <a key={href} href={href} aria-current={current === href.split("?")[0] ? "page" : undefined}>
            <Icon size={19} aria-hidden="true" /><span>{title}</span>
          </a>)}
        </div>)}
      </nav>
      <div className="workspace-nav-foot">{canTrash && <a href="/lixeira" aria-current={current === "/lixeira" ? "page" : undefined}><Trash2 size={18} aria-hidden="true" /> Lixeira</a>}<a href="/integracoes"><Plug size={18} aria-hidden="true" /> Integrações</a></div>
    </aside>
    <div className="crm-main">
      <header className="crm-bar workspace-bar">
        <div className="workspace-crumb">
          <button type="button" className="workspace-menu icon-action" aria-expanded={menu} aria-controls="workspace-navigation" aria-label={menu ? "Fechar navegação" : "Abrir navegação"} onClick={() => setMenu(!menu)}><Menu size={19} /></button>
          <PanelLeft className="workspace-panel-icon" size={17} aria-hidden="true" />
          {current === "/carteira" ? <a className="workspace-crumb-parent" href="/carteira?vista=contas">Clientes</a> : <span className="workspace-crumb-parent">EBA Growth</span>}<span aria-hidden="true">/</span><b>{title}</b>
        </div>
        <CommandButton />
        {current === "/" && (create ?
          <button type="button" className="crm-secondary workspace-create" onClick={create}><Plus size={17} />Criar</button> :
          <a href="/crm?acao=nova" className="crm-secondary workspace-create"><Plus size={17} />Criar</a>)}
        {initials && <span className="workspace-avatar" title={name} aria-label={name}>{initials}</span>}
      </header>
      <main className="crm-inner workspace-inner" id="workspace-main">{children}</main>
    </div>
  </div>;
}
