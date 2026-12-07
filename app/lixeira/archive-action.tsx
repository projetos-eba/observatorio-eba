"use client";

import { useId, useRef, useState } from "react";
import { DeleteButton } from "@/components/ui/delete-button";
import { workspaceError, writeWorkspace } from "../workspace/http";
import { useWorkspaceQuery } from "../workspace/use-query";
import type { TrashPreview, TrashTarget } from "./model";
import "./workspace.css";

const impacts = {
  client: "O cliente sairá da operação ativa e suas coletas serão pausadas. O histórico ficará disponível.",
  piece: "A peça sairá do planejamento. As publicações e os resultados já registrados ficarão disponíveis.",
  note: "A anotação sairá da lista e deixará de estar disponível para quem recebeu acesso.",
  capture: "A captura sairá da Caixa de entrada. Os registros criados a partir dela serão preservados.",
  material: "O material sairá da Biblioteca ativa. Arquivos, versões e referências já gravadas ficarão disponíveis.",
};

export function ArchiveAction({ item, title, onArchived, disabled }: {
  item: TrashTarget; title: string; onArchived: () => void; disabled?: boolean;
}) {
  const heading = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const attempt = useRef("");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const query = useWorkspaceQuery<TrashPreview>(open ? "/api/lixeira?" + new URLSearchParams({
    tipo: item.kind, marca: item.scope, id: item.target,
  }) : "", "Não foi possível conferir o item.");

  async function archive() {
    if (!query.data || query.data.archived || busy) return;
    setBusy(true);
    setError("");
    attempt.current ||= crypto.randomUUID();
    try {
      await writeWorkspace("/api/lixeira", {
        ...item, command: attempt.current, action: "archive",
        revision: query.data.revision, entityVersion: query.data.entityVersion,
      }, "Não foi possível mover o item para a Lixeira.");
      dialog.current?.close();
      onArchived();
    } catch (problem) {
      const failure = workspaceError(problem, "Não foi possível mover o item para a Lixeira.");
      setError(failure.message);
      if (failure.status === 409) {
        attempt.current = "";
        query.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  return <>
    <button type="button" className="crm-secondary" disabled={disabled} onClick={() => {
      attempt.current = "";
      setError("");
      query.reset();
      setOpen(true);
      dialog.current?.showModal();
    }}>Mover para a Lixeira</button>
    <dialog ref={dialog} className="trash-dialog" aria-labelledby={heading}
      onClose={() => { if (!dialog.current?.open) setOpen(false); }} onCancel={(event) => { if (busy) event.preventDefault(); }}>
      <h2 id={heading}>Mover para a Lixeira?</h2>
      <p><strong>{query.data?.title ?? title}</strong></p>
      <p>{impacts[item.kind]} A restauração pode ser feita na Lixeira.</p>
      {query.loading && <p role="status">Conferindo vínculos…</p>}
      {query.error && <p role="alert">{query.error.message} <button type="button" onClick={query.refresh}>Tentar novamente</button></p>}
      {query.data?.archived && <p role="status">O item já está na Lixeira.</p>}
      {query.data && query.data.impact.some(({ count }) => count > 0) && <ul>
        {query.data.impact.filter(({ count }) => count > 0).map(({ label, count }) => <li key={label}>{count} · {label}</li>)}
      </ul>}
      {error && <p role="alert">{error}</p>}
      <div className="eba-confirm-actions">
        <button type="button" className="crm-secondary" autoFocus disabled={busy} onClick={() => dialog.current?.close()}>Cancelar</button>
        <DeleteButton label={"Confirmar exclusão de " + (query.data?.title ?? title)}
          disabled={busy || query.loading || !!query.error || !query.data || query.data.archived}
          onClick={() => void archive()} />
      </div>
    </dialog>
  </>;
}
