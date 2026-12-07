"use client";

import { useState } from "react";
import { Slider } from "radix-ui";

export type RangeValue = [number, number];

function RangeBound({ label, value, min, max, adjust }: {
  label: string;
  value: number;
  min: number;
  max: number;
  adjust: (input: HTMLInputElement) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);

  function commit(input: HTMLInputElement) {
    if (draft === null) return;
    adjust(input);
    setDraft(null);
  }

  return <label>{label}<input type="number" inputMode="decimal"
    min={min / 100} max={max / 100} step="0.01" value={draft ?? value / 100}
    onChange={(event) => setDraft(event.currentTarget.value)}
    onBlur={(event) => commit(event.currentTarget)}
    onKeyDown={(event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        commit(event.currentTarget);
      }
    }} /></label>;
}

const reais = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const display = (cents: number) => reais.format(cents / 100);

export function RangeFilter({ high, value, change }: { high: number; value: RangeValue | null; change: (value: RangeValue | null) => void }) {
  const range: RangeValue = value ?? [0, high];
  const [notice, setNotice] = useState("");

  function adjust(index: 0 | 1, input: HTMLInputElement) {
    const amount = Math.round(input.valueAsNumber * 100);
    if (!Number.isSafeInteger(amount)) {
      setNotice("Informe um valor em reais. O limite anterior foi restaurado.");
      return;
    }

    const lower = index === 0 ? 0 : range[0];
    const upper = index === 0 ? range[1] : high;
    const adjusted = Math.max(lower, Math.min(upper, amount));
    const label = index === 0 ? "Mínimo" : "Máximo";
    setNotice(adjusted === amount ? "" : label + " ajustado para " + display(adjusted) + ".");
    if (adjusted !== range[index]) {
      change(index === 0 ? [adjusted, range[1]] : [range[0], adjusted]);
    }
  }

  return <details className="hub-range-filter">
    <summary>Faixa de mensalidade {value && <span>· Ativa</span>}</summary>
    <Slider.Root className="hub-range-track" min={0} max={high} step={1} value={range}
      onValueChange={([low, upper]) => {
        setNotice("");
        change([low, upper]);
      }}>
      <Slider.Track><Slider.Range /></Slider.Track>
      <Slider.Thumb aria-label="Mensalidade mínima" aria-valuetext={display(range[0])} />
      <Slider.Thumb aria-label="Mensalidade máxima" aria-valuetext={display(range[1])} />
    </Slider.Root>
    <div className="hub-range-numbers">
      <RangeBound label="Mínimo (R$)" value={range[0]} min={0} max={range[1]} adjust={(input) => adjust(0, input)} />
      <RangeBound label="Máximo (R$)" value={range[1]} min={range[0]} max={high} adjust={(input) => adjust(1, input)} />
      <button type="button" className="crm-secondary" onClick={() => {
        setNotice("");
        change(null);
      }} disabled={!value}>Limpar faixa</button>
    </div>
    <p className={notice ? "hub-range-notice" : "sr-only"} role="status">{notice}</p>
  </details>;
}
