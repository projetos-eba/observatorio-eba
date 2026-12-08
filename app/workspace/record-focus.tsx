"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { Focus, Minimize2 } from "lucide-react";
import "./record-focus.css";

export function RecordFocusButton({ active, onChange }: { active: boolean; onChange: (value: boolean) => void }) {
  const button = useRef<HTMLButtonElement>(null);
  const position = useRef<{ anchor: Element | null; top: number; field: HTMLInputElement | HTMLTextAreaElement | null; start: number | null; end: number | null } | undefined>(undefined);
  function change() {
    const field = document.activeElement;
    const editor = button.current?.closest("[data-focus-record]");
    const current = editor && editor.contains(field) && (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) ? field : null;
    const anchor = current ?? button.current;
    position.current = {anchor,top:anchor?.getBoundingClientRect().top ?? 0,field:current,start:current?.selectionStart ?? null,end:current?.selectionEnd ?? null};
    onChange(!active);
  }
  useLayoutEffect(()=>{
    const saved = position.current;
    if (!saved) return;
    position.current=undefined;
    if (saved.anchor?.isConnected) window.scrollBy(0,saved.anchor.getBoundingClientRect().top-saved.top);
    if (active && saved.field?.isConnected) {
      saved.field.focus({preventScroll:true});
      if (saved.start!==null && saved.end!==null) saved.field.setSelectionRange(saved.start,saved.end);
    } else button.current?.focus({preventScroll:true});
  },[active]);
  useEffect(()=>{
    if (!active) return;
    const escape = (event:KeyboardEvent) => {
      if(event.key==="Escape" && !event.defaultPrevented && !event.isComposing &&
        !document.querySelector('dialog[open], [role="menu"][data-open]')){
        event.preventDefault();button.current?.click();
      }
    };
    window.addEventListener("keydown",escape);
    return ()=>window.removeEventListener("keydown",escape);
  },[active]);
  const Icon=active ? Minimize2 : Focus;
  return <button ref={button} type="button" className="crm-secondary workspace-focus-toggle" aria-pressed={active} onClick={change}>
    <Icon size={16} aria-hidden="true"/> {active ? "Sair do modo foco" : "Modo foco"}
  </button>;
}
