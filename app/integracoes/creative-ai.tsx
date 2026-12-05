"use client";
import { useState } from "react";
import { json } from "../conteudo/biblioteca/model";
import { path, useData } from "../conteudo/biblioteca/client";
type Settings = {
  providers: { provider: string; enabled: number; monthlyCents: number }[];
  usage: { provider: string; used: number }[];
  pending: { id: string; provider: string; reserved: number }[];
};
export function CreativeAI() {
  const [tick, refresh] = useState(0),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const url = path("eba", { config: "1" }, "/ia"),
    state = useData<Settings>(url, tick);
  if (!state.data)
    return state.error ? (
      <p role="status">{state.error}</p>
    ) : (
      <p>Carregando configuração…</p>
    );
  return (
    <section className="hub-panel bc-form">
      <h3>IA da Biblioteca Criativa</h3>
      {["openai", "claude"].map((provider) => {
        const current = state.data?.providers.find(
          (p) => p.provider === provider,
        );
        return (
          <form
            className="bc-form"
            key={provider}
            onSubmit={async (e) => {
              e.preventDefault();
              if (busy) return;
              const form = e.currentTarget,
                f = new FormData(form);
              setBusy(true);
              try {
                await json(url, {
                  action: "configurar",
                  provider,
                  key: f.get("key"),
                  enabled: f.has("enabled"),
                  monthlyCents: Math.round(Number(f.get("cap")) * 100),
                });
                form.reset();
                refresh((n) => n + 1);
                setMessage("Configuração salva.");
              } catch (e) {
                setMessage((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <h4>{provider === "openai" ? "OpenAI" : "Claude"}</h4>
            <label>
              Chave do projeto
              <input
                type="password"
                autoComplete="new-password"
                name="key"
                placeholder={current ? "Chave já cadastrada" : "Chave da API"}
              />
            </label>
            <label>
              Teto mensal em US$
              <input
                type="number"
                name="cap"
                min={0}
                step=".01"
                defaultValue={(current?.monthlyCents || 0) / 100}
              />
            </label>
            <p>
              Consumo e reservas do mês · US${" "}
              {(
                (state.data?.usage.find((p) => p.provider === provider)?.used ||
                  0) / 100
              ).toFixed(2)}
            </p>
            <label>
              <input
                type="checkbox"
                name="enabled"
                defaultChecked={!!current?.enabled}
              />{" "}
              Ativar para a equipe
            </label>
            <button className="crm-secondary" disabled={busy}>
              Testar e salvar
            </button>
          </form>
        );
      })}
      {state.data.pending.map((p) => (
        <form
          key={p.id}
          className="bc-form"
          onSubmit={async (e) => {
            e.preventDefault();
            const cents = Math.round(
              Number(new FormData(e.currentTarget).get("cost")) * 100,
            );
            try {
              await json(url, { action: "conciliar", id: p.id, cents });
              refresh((n) => n + 1);
            } catch (e) {
              setMessage((e as Error).message);
            }
          }}
        >
          <b>Conferir consumo · {p.provider}</b>
          <small>{p.id}</small>
          <label>
            Custo confirmado no provedor em US$
            <input required type="number" min="0" step=".01" name="cost" />
          </label>
          <button className="crm-secondary">Registrar conferência</button>
        </form>
      ))}
      <p role="status">{message}</p>
    </section>
  );
}
