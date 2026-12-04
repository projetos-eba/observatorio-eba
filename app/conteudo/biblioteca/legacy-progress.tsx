"use client";
import { useState } from "react";
import { json } from "./model";
import { path } from "./client";
const labels = {
  planejada: "Planejada",
  producao: "Em produção",
  publicada: "Marcada como publicada",
};
type Entry = { day: number; status: keyof typeof labels };
export function LegacyProgress({
  brand,
  onDone,
}: {
  brand: string;
  onDone: () => void;
}) {
  const [entries, set] = useState<Entry[]>([]),
    [message, report] = useState(""),
    [busy, working] = useState(false);
  return (
    <details className="hub-panel">
      <summary>Conferir progresso da grade local</summary>
      <p>
        O arquivo JSON exportado do navegador registra o andamento antigo. A
        equipe confirma publicações pela ficha editorial.
      </p>
      <input
        aria-label="Progresso do navegador em JSON"
        type="file"
        accept=".json"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          set([]);
          report("");
          if (!f) return;
          try {
            if (f.size > 4096) throw Error("Arquivo muito longo.");
            const value = JSON.parse(await f.text());
            if (!value || typeof value !== "object" || Array.isArray(value))
              throw Error("Formato inválido.");
            const parsed = Object.entries(value).map(([key, status]) => {
              const day = Number(key);
              if (
                !Number.isInteger(day) ||
                day < 1 ||
                day > 30 ||
                typeof status !== "string" ||
                !Object.hasOwn(labels, status)
              )
                throw Error("Confira os dias e status no arquivo.");
              return { day, status: status as keyof typeof labels };
            });
            set(parsed);
            if (!parsed.length)
              report("O navegador não registrou alterações na grade.");
          } catch (e) {
            report((e as Error).message);
          }
        }}
      />
      {entries.length > 0 && (
        <>
          <ul>
            {entries.map((x) => (
              <li key={x.day}>
                Dia {x.day} · {labels[x.status]}
              </li>
            ))}
          </ul>
          <button
            className="crm-secondary"
            disabled={busy}
            onClick={async () => {
              working(true);
              try {
                await json(path(brand), {
                  action: "conferir-progresso",
                  entries,
                });
                set([]);
                report("Histórico da grade conferido.");
                onDone();
              } catch (e) {
                report((e as Error).message);
              } finally {
                working(false);
              }
            }}
          >
            Confirmar conferência
          </button>
        </>
      )}
      <p role="status">{message}</p>
    </details>
  );
}
