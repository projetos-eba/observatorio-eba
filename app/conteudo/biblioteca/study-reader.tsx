"use client";

import {
  BookOpen,
  Bookmark,
  Check,
  CheckSquare,
  CircleAlert,
  FileText,
  Flag,
  Layers,
  Lightbulb,
  Link2,
  ListOrdered,
  Target,
  Zap,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useData, path } from "./client";
import { json, type Material } from "./model";
import {
  blockLabels,
  contentFor,
  evidenceLabels,
  filledBlocks,
  sourceUrl,
  type LibraryCollection,
  type ReadingPosition,
  type ReadingState,
  type StudyBlock,
} from "./study";

export const studyPath = (brand: string, query: Record<string, string> = {}) =>
  path(brand, query, "/estudo");
type ReadDetail = ReadingState & {
  versions: { version: number; created: string }[];
  collections: (LibraryCollection & { selected: number })[];
};
const empty = {
  later: false,
  position: null,
  progress: 0,
  completed: false,
  checks: {},
  versions: [],
  collections: [],
};
const styling = {
  summary: Zap,
  explanation: BookOpen,
  concepts: Layers,
  steps: ListOrdered,
  example: Target,
  checklist: CheckSquare,
  application: Flag,
  insight: Lightbulb,
  when: Target,
  objective: Flag,
  proof: Check,
  script: FileText,
  techniques: Layers,
  mistakes: CircleAlert,
  formula: Zap,
  trigger: Lightbulb,
};

export function StudyBlocks({
  blocks,
  checks = {},
  onCheck,
  use,
  kind,
}: {
  blocks: StudyBlock[];
  checks?: Record<string, boolean>;
  onCheck?: (id: string, on: boolean) => void;
  use?: () => void;
  kind?: Material["kind"];
}) {
  return (
    <div
      className="p08-blocks"
      data-format={kind === "Formato" || kind === "Gancho" || undefined}
    >
      {blocks.map((block) => {
        const Icon = styling[block.kind];
        const steps =
          block.kind === "steps" ||
          block.kind === "when" ||
          block.kind === "mistakes";
        const List = block.kind === "steps" ? "ol" : "ul";
        return (
          <section
            key={block.id}
            id={"bc-" + block.id}
            data-reading-section={block.id}
            className="p08-panel p08-reading-block"
            data-kind={block.kind}
          >
            <h2>
              <span className="p08-small-icon">
                <Icon size={21} />
              </span>
              {kind === "Formato" && block.kind === "steps"
                ? "Estrutura do formato"
                : blockLabels[block.kind]}
            </h2>
            {block.evidence && (
              <span className="p08-chip">{evidenceLabels[block.evidence]}</span>
            )}
            {block.text &&
              (steps ? (
                <List>
                  {block.text
                    .split("\n")
                    .filter((line) => line.trim())
                    .map((line, index) => (
                      <li key={index}>{line}</li>
                    ))}
                </List>
              ) : (
                <p className="p08-block-text">{block.text}</p>
              ))}
            {block.checks?.map((check) => (
              <label className="p08-check" key={check.id}>
                <input
                  type="checkbox"
                  checked={!!checks[check.id]}
                  disabled={!onCheck}
                  onChange={(event) =>
                    onCheck?.(check.id, event.target.checked)
                  }
                />
                {check.label}
              </label>
            ))}
            {block.url && sourceUrl.safeParse(block.url).success && (
              <a
                className="link-action"
                href={block.url}
                target="_blank"
                rel="noreferrer"
              >
                <Link2 size={16} />{" "}
                {block.evidence === "validated"
                  ? "Abrir evidência"
                  : "Abrir referência"}
              </a>
            )}
            {block.kind === "application" && use && (
              <button className="crm-primary" type="button" onClick={use}>
                Usar na pauta
              </button>
            )}
          </section>
        );
      })}
    </div>
  );
}

export function useReading(
  brand: string,
  item: Material | undefined,
  enabled: boolean,
) {
  const [tick, setTick] = useState(0);
  const [error, setError] = useState("");
  const url = studyPath(brand);
  const data = useData<ReadDetail>(
    item && enabled
      ? studyPath(brand, { id: item.id, versao: String(item.version) })
      : "",
    tick,
  );
  const state = data.data ?? empty;
  const key = item ? item.id + ":" + item.version : "";
  const [optimistic, setOptimistic] = useState<{
    key: string;
    applied: Partial<ReadingState>;
    pending: { token: symbol; patch: Partial<ReadingState> }[];
  }>();
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const prior = useRef("");
  function merge(current: Partial<ReadingState>, patch: Partial<ReadingState>) {
    return {
      ...current,
      ...patch,
      checks: { ...current.checks, ...patch.checks },
    };
  }
  const shown =
    optimistic?.key === key
      ? (optimistic.pending.reduce(
          (value, { patch }) => merge(value, patch),
          merge(state, optimistic.applied),
        ) as ReadingState)
      : state;
  function write(
    action: Record<string, unknown>,
    patch?: Partial<ReadingState>,
    reload = false,
  ) {
    if (!item || !enabled) return Promise.resolve(false);
    const token = Symbol();
    if (patch)
      setOptimistic((old) => {
        const current =
          old?.key === key ? old : { key, applied: {}, pending: [] };
        return { ...current, pending: [...current.pending, { token, patch }] };
      });
    const task = queue.current.then(async () => {
      let committed = false;
      try {
        await json(url, { id: item.id, version: item.version, ...action });
        committed = true;
        if (reload) setTick((value) => value + 1);
        setError("");
      } catch (problem) {
        setError((problem as Error).message);
      } finally {
        if (patch)
          setOptimistic((old) =>
            old?.key === key
              ? {
                  ...old,
                  applied: committed ? merge(old.applied, patch) : old.applied,
                  pending: old.pending.filter((item) => item.token !== token),
                }
              : old,
          );
      }
      return committed;
    });
    queue.current = task;
    return task;
  }
  function capture(position: ReadingPosition, progress: number) {
    const stamp = key + ":" + position.kind + ":" + position.value;
    if (stamp === prior.current) return;
    prior.current = stamp;
    void write(
      { action: "position", position, progress },
      { position, progress: Math.max(shown.progress, progress) },
    ).then((ok) => {
      if (!ok && prior.current === stamp) prior.current = "";
    });
  }
  return { ...state, ...shown, error: error || data.error, write, capture };
}

export function ObserveReading({
  blocks,
  capture,
}: {
  blocks: StudyBlock[];
  capture: (position: ReadingPosition, progress: number) => void;
}) {
  const callback = useRef(capture);
  useEffect(() => {
    callback.current = capture;
  }, [capture]);
  const ids = blocks.map((block) => block.id).join(",");
  useEffect(() => {
    const sections = ids
      .split(",")
      .filter(Boolean)
      .map((id) => document.getElementById("bc-" + id))
      .filter((element) => element !== null);
    let timer: ReturnType<typeof setTimeout> | undefined;
    function record() {
      const active = sections
        .map((element, index) => {
          const rect = element.getBoundingClientRect();
          return (
            rect.top < window.innerHeight * (index ? 0.58 : 0.83) &&
            rect.bottom > 88
          );
        })
        .lastIndexOf(true);
      if (active >= 0)
        callback.current(
          { kind: "section", value: sections[active].dataset.readingSection! },
          Math.floor((active / sections.length) * 100),
        );
    }
    function scroll() {
      clearTimeout(timer);
      timer = setTimeout(record, 450);
    }
    function unload() {
      clearTimeout(timer);
    }
    window.addEventListener("scroll", scroll, { passive: true });
    return () => {
      unload();
      window.removeEventListener("scroll", scroll);
    };
  }, [ids]);
  return null;
}

export function ReadingPanel({
  value,
  progress,
  after,
  resume,
  readOnly = false,
  sections,
}: {
  value: ReturnType<typeof useReading>;
  progress: boolean;
  after: ReactNode;
  resume: () => void;
  readOnly?: boolean;
  sections: number;
}) {
  const percent = value.completed ? 100 : value.progress;
  return (
    <section className="p08-panel p08-reading-progress">
      <h2>
        <BookOpen size={22} /> Progresso de leitura
      </h2>
      {progress && (
        <>
          <strong>{percent}% concluído</strong>
          <progress
            value={percent}
            max={100}
            aria-label="Progresso de leitura"
          />
          {!!sections && (
            <small>
              {sections} {sections === 1 ? "seção" : "seções"} de estudo
            </small>
          )}
        </>
      )}
      <div className="p08-reading-actions">
        {value.position && (
          <button type="button" className="crm-secondary" onClick={resume}>
            Retomar leitura
          </button>
        )}
        {!readOnly && (
          <>
            <button
              type="button"
              className="crm-secondary"
              aria-pressed={value.later}
              onClick={() =>
                void value.write(
                  { action: "later", on: !value.later },
                  { later: !value.later },
                )
              }
            >
              <Bookmark size={17} />{" "}
              {value.later ? "Salvo para ler depois" : "Ler depois"}
            </button>
            {progress && (
              <button
                type="button"
                className="link-action"
                onClick={() =>
                  void value.write(
                    { action: "complete", on: !value.completed },
                    { completed: !value.completed },
                  )
                }
              >
                {value.completed
                  ? "Marcar como pendente"
                  : "Marcar como concluído"}
              </button>
            )}
          </>
        )}
      </div>
      {after}
      {value.error && <p role="alert">{value.error}</p>}
    </section>
  );
}

export function readingBlocks(item: Material) {
  const study = contentFor(item);
  return study ? filledBlocks(study) : [];
}
