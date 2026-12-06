"use client";

import { Slider } from "radix-ui";

export type RangeValue = [number, number];

export function RangeFilter({ high, value, change }: { high: number; value: RangeValue | null; change: (value: RangeValue | null) => void }) {
  const range: RangeValue = value ?? [0, high];
  function adjust(index: 0 | 1, text: string) {
    const amount = Math.round(Number(text) * 100);
    if (!Number.isSafeInteger(amount)) return;
    change(index === 0 ? [Math.max(0, Math.min(range[1], amount)), range[1]] : [range[0], Math.min(high, Math.max(range[0], amount))]);
  }

  return <details className="hub-range-filter">
    <summary>Faixa de mensalidade {value && <span>· Ativa</span>}</summary>
    <Slider.Root className="hub-range-track" min={0} max={high} step={1} value={range} onValueChange={([low, high]) => change([low, high])}>
      <Slider.Track><Slider.Range /></Slider.Track>
      <Slider.Thumb aria-label="Mensalidade mínima" aria-valuetext={`R$ ${(range[0] / 100).toLocaleString("pt-BR")}`} />
      <Slider.Thumb aria-label="Mensalidade máxima" aria-valuetext={`R$ ${(range[1] / 100).toLocaleString("pt-BR")}`} />
    </Slider.Root>
    <div className="hub-range-numbers">
      <label>Mínimo (R$)<input type="number" min={0} max={range[1] / 100} step=".01" key={range[0]} defaultValue={range[0] / 100} onBlur={(event) => adjust(0, event.currentTarget.value)} /></label>
      <label>Máximo (R$)<input type="number" min={range[0] / 100} max={high / 100} step=".01" key={range[1]} defaultValue={range[1] / 100} onBlur={(event) => adjust(1, event.currentTarget.value)} /></label>
      <button type="button" className="crm-secondary" onClick={() => change(null)} disabled={!value}>Limpar faixa</button>
    </div>
  </details>;
}
