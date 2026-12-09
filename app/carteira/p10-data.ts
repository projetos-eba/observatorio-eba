"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { P10Data } from "./p10-model";

export function useP10(company: string, minute: string) {
  const [data, setData] = useState<P10Data>();
  const [error, setError] = useState("");
  const generation = useRef(0);
  const refresh = useCallback(async () => {
    const current = ++generation.current;
    try {
      const response = await fetch("/api/carteira/p10?" + new URLSearchParams({ conta: company, ata: minute }), { cache: "no-store" });
      const value = await response.json() as P10Data & { error?: string };
      if (!response.ok) throw Error(value.error);
      if (current === generation.current) {
        setData(value);
        setError("");
      }
    } catch (e) {
      if (current === generation.current) setError(e instanceof Error ? e.message : "Carregamento indisponível.");
    }
  }, [company, minute]);
  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active) void refresh(); });
    return () => { active = false; };
  }, [refresh]);
  return { data, error, refresh };
}

type Receipt = { id: string; revision: number; company: string; task?: string };
export async function commitP10(input: Record<string, unknown>): Promise<Receipt> {
  const response = await fetch("/api/carteira/p10", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
  });
  const result = await response.json() as Receipt & { error?: string };
  if (!response.ok) throw Error(result.error || "Não foi possível salvar.");
  return result;
}

export function useDraft<T extends object>(kind: "onboarding" | "minute", id: string, company: string, initial: T, savedRevision: number) {
  const [value, setValue] = useState(initial);
  const [status, setStatus] = useState(() => !savedRevision ? "" :
    ("complete" in initial && initial.complete) || ("status" in initial && initial.status !== "Rascunho")
      ? "Alterações salvas" : "Rascunho salvo");
  const [error, setError] = useState("");
  const state = useRef({
    pending: Promise.resolve<Receipt | undefined>(undefined),
    revision: savedRevision,
    saved: JSON.stringify(initial),
    token: { body: "", command: "" },
  });
  const save = useCallback((snapshot: T, force = false) => {
    const current = state.current;
    const payload = JSON.stringify(snapshot);
    const next = current.pending.catch(() => undefined).then(async () => {
      if (current.saved === payload && !force) return { id, company, revision: current.revision };
      setStatus("Salvando…");
      const input = { id, company, kind, revision: current.revision, data: snapshot };
      const body = JSON.stringify(input);
      if (body !== current.token.body) current.token = { body, command: crypto.randomUUID() };
      try {
        const result = await commitP10({ ...input, command: current.token.command });
        current.saved = payload;
        current.revision = result.revision;
        setError("");
        setStatus(kind === "onboarding" && "complete" in snapshot && snapshot.complete ? "Configuração salva"
          : kind === "minute" && "status" in snapshot && snapshot.status !== "Rascunho" ? "Alterações salvas" : "Rascunho salvo");
        return result;
      } catch (error) {
        setError(error instanceof Error ? error.message : "Não foi possível salvar.");
        setStatus("");
        throw error;
      }
    });
    current.pending = next;
    return next;
  }, [kind, id, company]);
  useEffect(() => {
    const handle = setTimeout(() => {
      if (!(kind === "minute" && "status" in value && value.status !== "Rascunho") &&
        !(kind === "onboarding" && "complete" in value && value.complete))
        void save(value).catch(() => {});
    }, 750);
    return () => clearTimeout(handle);
  }, [kind, save, value]);
  useEffect(() => {
    const current = state.current;
    const preserve = (event: BeforeUnloadEvent) => {
      if (JSON.stringify(value) !== current.saved) event.preventDefault();
    };
    window.addEventListener("beforeunload", preserve);
    return () => window.removeEventListener("beforeunload", preserve);
  }, [value]);
  return { value, setValue, save, status, error };
}
