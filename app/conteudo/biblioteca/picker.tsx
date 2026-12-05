"use client";
import { useState } from "react";
import { DeleteButton } from "@/components/ui/delete-button";
import { path, useData, type List } from "./client";
import type { Selection } from "./model";
export function ReferencePicker({
  brand,
  refs,
  onChange,
  label = "Referências da Biblioteca",
  limit = 20,
}: {
  brand: string;
  refs: Selection;
  onChange: (v: Selection) => void;
  label?: string;
  limit?: number;
}) {
  const [term, setTerm] = useState("");
  const list = useData<List>(term.trim() ? path(brand, { q: term, disponiveis: "1" }) : "");
  return (
    <fieldset className="cw hub-choice">
      <legend>{label}</legend>
      {refs.map((x) => (
        <div className="bc-actions" key={x.id}>
          <span>
            {x.title} · v{x.version}
          </span>
          <DeleteButton
            label={"Retirar referência: " + x.title}
            onClick={() => onChange(refs.filter((r) => r.id !== x.id))}
          />
        </div>
      ))}
      <label>
        Buscar referências
        <input
          type="search"
          value={term}
          placeholder="Assunto, título ou código"
          onChange={(e) => setTerm(e.target.value)}
        />
      </label>
      {list.error && <p role="alert">{list.error}</p>}
      {list.data?.items.slice(0, 8).map((x) => (
        <button
          key={x.id}
          type="button"
          className="crm-secondary"
          disabled={refs.some((r) => r.id === x.id) || refs.length >= limit}
          onClick={() => {
            onChange([...refs, x]);
            setTerm("");
          }}
        >
          {x.title} · {x.kind}
        </button>
      ))}
      {term && list.data && !list.data.items.length && (
        <p>Nenhum material encontrado.</p>
      )}
    </fieldset>
  );
}
