"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { Check, X, type LucideIcon } from "lucide-react";
import "./design-system.css";

export function useWorkspaceDialog(initial: string) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const panel = dialog.current;
    if (!panel) return;
    const previous = document.activeElement;
    panel.showModal();
    panel.querySelector<HTMLElement>(initial)?.focus({ preventScroll: true });
    return () => {
      panel.close();
      if (previous instanceof HTMLElement && previous.isConnected && document.body.contains(previous)) {
        previous.focus({ preventScroll: true });
      }
    };
  }, [initial]);
  return dialog;
}

export function FormHeading({ id, icon: Icon, title, description, close, busy }: {
  id: string;
  icon: LucideIcon;
  title: string;
  description?: string;
  close: () => void;
  busy?: boolean;
}) {
  return <header className="hub-form-heading">
    <span className="hub-form-icon"><Icon size={24} aria-hidden="true" /></span>
    <div><h2 id={id} tabIndex={-1}>{title}</h2>{description && <p>{description}</p>}</div>
    <button type="button" className="hub-icon-button" aria-label="Fechar" onClick={close} disabled={busy}><X size={21} /></button>
  </header>;
}

export function FormSteps({ title, steps, current }: { title: string; steps: readonly string[]; current: number }) {
  return <ol className="hub-steps" aria-label={title}>
    {steps.map((step, index) => <li key={step} aria-current={index === current ? "step" : undefined} data-complete={index < current}>
      <span aria-hidden="true">{index < current ? <Check size={17} /> : index + 1}</span>
      <span>{step}</span>
      {index < current && <span className="sr-only">Etapa concluída</span>}
    </li>)}
  </ol>;
}

export function FormProgress({ current, count }: { current: number; count: number }) {
  const percent = Math.round(100 * (current + 1) / count);
  return <div className="hub-form-progress">
    <b>Progresso</b>
    <progress max={count} value={current + 1} aria-label={`Etapa ${current + 1} de ${count}`} />
    <span>{percent}% · Etapa {current + 1} de {count}</span>
  </div>;
}

export function SelectionCards({ legend, value, items, onChange, compact }: {
  legend: string;
  value: string;
  items: { value: string; label: string; icon: LucideIcon; description?: string }[];
  onChange: (value: string) => void;
  compact?: boolean;
}) {
  const name = useId();
  return <fieldset className={compact ? "hub-selection hub-selection-compact" : "hub-selection"}>
    <legend>{legend}</legend>
    <div>
      {items.map(({ value: option, label, icon: Icon, description }) => <label key={option}>
        <input type="radio" name={name} value={option} checked={value === option} onChange={() => onChange(option)} />
        <span><Icon size={20} aria-hidden="true" />{description ? <span className="hub-selection-copy"><b>{label}</b><small>{description}</small></span> : label}<Check size={14} className="hub-selection-check" aria-hidden="true" /></span>
      </label>)}
    </div>
  </fieldset>;
}

export function FormMessage({ children }: { children: ReactNode }) {
  return <p className="hub-form-message" role="alert">{children}</p>;
}
