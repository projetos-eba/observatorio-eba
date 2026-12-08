"use client";

import {
  ArrowRight,
  ChevronDown,
  ChevronRight,
  CirclePlus,
  Expand,
  GitFork,
  ListTree,
  Minus,
  Plus,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ProjectDialog } from "../../projetos/context-panel";
import { libraryUrl } from "./model";
import type { MindMap, StudyContent } from "./study";

function layoutMap(map: MindMap, folded: Set<string>) {
  const children = new Map<string, string[]>();
  for (const edge of map.edges) {
    children.set(edge.from, [...(children.get(edge.from) ?? []), edge.to]);
  }
  const positions = new Map<string, { x: number; y: number; tone: number }>();
  const visited = new Set<string>();
  const hidden = new Set<string>();
  const roots = map.nodes.filter(
    (node) => !map.edges.some((edge) => edge.to === node.id),
  );
  let row = 0;
  let columns = 1;
  function hide(id: string) {
    if (hidden.has(id) || visited.has(id)) return;
    hidden.add(id);
    for (const child of children.get(id) ?? []) hide(child);
  }
  function place(id: string, depth: number, tone = 0): number | undefined {
    if (visited.has(id)) return;
    visited.add(id);
    hidden.delete(id);
    columns = Math.max(columns, depth + 1);
    const next = children.get(id) ?? [];
    if (folded.has(id)) next.forEach(hide);
    const rows = folded.has(id)
      ? []
      : next.flatMap((child, index) => {
          const y = place(
            child,
            depth + 1,
            depth === 0 ? (index % 5) + 1 : tone,
          );
          return y === undefined ? [] : [y];
        });
    const y = rows.length ? (rows[0] + rows[rows.length - 1]) / 2 : row++;
    positions.set(id, { x: 28 + depth * 236, y: 28 + y * 72, tone });
    return y;
  }
  for (const root of roots) place(root.id, 0);
  for (const node of map.nodes) if (!hidden.has(node.id)) place(node.id, 0);
  return {
    positions,
    width: Math.max(256, columns * 236),
    height: Math.max(280, row * 72 + 20),
    children,
  };
}

export function MapView({
  study,
  brand,
  titles,
  onChange,
}: {
  study: StudyContent;
  brand: string;
  titles: Record<string, string>;
  onChange?: (study: StudyContent) => void;
}) {
  const map = study.map;
  const hasNodes = map.nodes.length > 0;
  const [selected, select] = useState(map.nodes[0]?.id ?? "");
  const [userZoom, setZoom] = useState<number>();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [linear, setLinear] = useState(false);
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [target, setTarget] = useState("");
  const viewport = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    x: number;
    y: number;
    left: number;
    top: number;
  } | null>(null);
  const graph = layoutMap(map, collapsed);
  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const observer = new ResizeObserver(() =>
      setSize({ width: element.clientWidth, height: element.clientHeight }),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [linear, hasNodes]);
  const fit = size.width
    ? Math.max(
        0.35,
        Math.min(1, size.width / graph.width, size.height / graph.height),
      )
    : 1;
  const zoom = userZoom ?? fit;
  const node = map.nodes.find((item) => item.id === selected) ?? map.nodes[0];
  const label = (id: string) =>
    map.nodes.find((node) => node.id === id)?.label ?? "";
  const extra = node && study.nodeDetails[node.id];
  const edges = node
    ? map.edges.filter((edge) => edge.from === node.id || edge.to === node.id)
    : [];
  const addNode = () => {
    const id = crypto.randomUUID();
    onChange?.({
      ...study,
      map: { ...map, nodes: [...map.nodes, { id, label: "Novo conceito" }] },
    });
    select(id);
  };
  return (
    <div className="p08-map">
      <div className="p08-map-tools">
        <button
          className="crm-secondary"
          type="button"
          aria-pressed={linear}
          onClick={() => setLinear(!linear)}
        >
          <ListTree size={17} />{" "}
          {linear ? "Ver diagrama" : "Alternativa textual"}
        </button>
        {!linear && (
          <div className="bc-actions" aria-label="Zoom do mapa">
            <button
              className="icon-action"
              type="button"
              aria-label="Diminuir zoom"
              onClick={() => setZoom(Math.max(0.35, zoom - 0.15))}
            >
              <Minus size={17} />
            </button>
            <output aria-live="polite">{Math.round(zoom * 100)}%</output>
            <button
              className="icon-action"
              type="button"
              aria-label="Aumentar zoom"
              onClick={() => setZoom(Math.min(2, zoom + 0.15))}
            >
              <Plus size={17} />
            </button>
            <button
              className="crm-secondary"
              type="button"
              onClick={() => {
                setZoom(undefined);
                viewport.current?.scrollTo(0, 0);
              }}
            >
              Ajustar
            </button>
          </div>
        )}
        {onChange && (
          <button
            className="crm-primary"
            type="button"
            onClick={addNode}
            disabled={map.nodes.length >= 60}
          >
            <CirclePlus size={17} /> Novo nó
          </button>
        )}
      </div>
      {!node ? (
        <p>Adicione conceitos para montar o mapa do material.</p>
      ) : (
        <div className="p08-map-layout">
          {linear ? (
            <div className="p08-map-text" aria-label="Nós e conexões">
              <ol>
                {map.nodes.map((item) => (
                  <li key={item.id}>
                    <button
                      className="link-action"
                      type="button"
                      aria-pressed={item.id === node.id}
                      onClick={() => select(item.id)}
                    >
                      {item.label}
                    </button>
                    {study.nodeDetails[item.id]?.text && (
                      <p>{study.nodeDetails[item.id].text}</p>
                    )}
                    <ul>
                      {map.edges
                        .filter((edge) => edge.from === item.id)
                        .map((edge) => (
                          <li key={JSON.stringify(edge)}>
                            {edge.label || "Conecta a"} · {label(edge.to)}
                          </li>
                        ))}
                    </ul>
                  </li>
                ))}
              </ol>
            </div>
          ) : (
            <div
              ref={viewport}
              className="p08-map-viewport"
              tabIndex={0}
              aria-label="Diagrama do mapa. Use as setas para deslocar ou Tab para selecionar um nó."
              onPointerDown={(event) => {
                if (
                  (event.target as HTMLElement).closest("button") ||
                  event.pointerType === "touch"
                )
                  return;
                drag.current = {
                  x: event.clientX,
                  y: event.clientY,
                  left: event.currentTarget.scrollLeft,
                  top: event.currentTarget.scrollTop,
                };
                event.currentTarget.setPointerCapture(event.pointerId);
              }}
              onPointerMove={(event) => {
                if (!drag.current) return;
                event.currentTarget.scrollLeft =
                  drag.current.left + drag.current.x - event.clientX;
                event.currentTarget.scrollTop =
                  drag.current.top + drag.current.y - event.clientY;
              }}
              onLostPointerCapture={() => {
                drag.current = null;
              }}
            >
              <div
                style={{
                  width: graph.width * zoom,
                  height: graph.height * zoom,
                  position: "relative",
                }}
              >
                <div
                  className="p08-map-canvas"
                  style={{
                    width: graph.width,
                    height: graph.height,
                    transform: "scale(" + zoom + ")",
                  }}
                >
                  <svg
                    aria-hidden="true"
                    width={graph.width}
                    height={graph.height}
                  >
                    {map.edges.map((edge) => {
                      const from = graph.positions.get(edge.from),
                        to = graph.positions.get(edge.to);
                      if (!from || !to || collapsed.has(edge.from)) return null;
                      const x = from.x + 174,
                        y = from.y + 24,
                        end = to.y + 24;
                      const curve =
                        edge.from === edge.to
                          ? `M ${x} ${y} c 54 0 36 -58 -16 -23`
                          : `M ${x} ${y} C ${x + 56} ${y}, ${to.x - 56} ${end}, ${to.x} ${end}`;
                      return (
                        <path
                          key={JSON.stringify(edge)}
                          d={curve}
                          data-tone={to.tone || from.tone}
                          data-active={
                            edge.from === node.id || edge.to === node.id
                          }
                        />
                      );
                    })}
                  </svg>
                  {[...graph.positions].map(([id, { x, y, tone }]) => (
                    <button
                      type="button"
                      className="p08-map-node"
                      data-tone={tone}
                      key={id}
                      style={{ left: x, top: y }}
                      aria-pressed={id === node.id}
                      onClick={() => select(id)}
                    >
                      {label(id)}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
          <aside
            className="p08-panel p08-map-node-detail"
            aria-label="Detalhes do nó"
          >
            <h3>
              <GitFork size={19} /> {node.label}
            </h3>
            {!onChange && extra?.text && <p>{extra.text}</p>}
            {extra?.material && titles[extra.material] && (
              <a
                className="crm-secondary"
                href={libraryUrl(brand, extra.material)}
              >
                {titles[extra.material]} <ArrowRight size={16} />
              </a>
            )}
            {!linear && !!graph.children.get(node.id)?.length && (
              <button
                className="crm-secondary"
                type="button"
                aria-expanded={!collapsed.has(node.id)}
                onClick={() => {
                  const next = new Set(collapsed);
                  if (next.has(node.id)) next.delete(node.id);
                  else next.add(node.id);
                  setCollapsed(next);
                }}
              >
                {collapsed.has(node.id) ? (
                  <ChevronRight size={17} />
                ) : (
                  <ChevronDown size={17} />
                )}{" "}
                {collapsed.has(node.id) ? "Expandir ramo" : "Recolher ramo"}
              </button>
            )}
            {!!edges.length && (
              <ul className="p08-node-links">
                {edges.map((edge) => (
                  <li key={JSON.stringify(edge)}>
                    <button
                      className="link-action"
                      type="button"
                      onClick={() => {
                        const id = edge.from === node.id ? edge.to : edge.from;
                        select(id);
                        setCollapsed(new Set());
                      }}
                    >
                      {edge.label ||
                        (edge.from === node.id
                          ? "Conecta a"
                          : "Conectado por")}{" "}
                      · {label(edge.from === node.id ? edge.to : edge.from)}
                    </button>
                    {onChange && (
                      <button
                        className="crm-secondary"
                        type="button"
                        onClick={() =>
                          onChange({
                            ...study,
                            map: {
                              ...map,
                              edges: map.edges.filter((item) => item !== edge),
                            },
                          })
                        }
                      >
                        Remover conexão
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {onChange && (
              <div className="p08-map-edit">
                <label>
                  Nome do conceito
                  <input
                    maxLength={240}
                    defaultValue={node.label}
                    key={node.id}
                    onBlur={(event) => {
                      const value = event.target.value.trim();
                      if (!value) event.target.value = node.label;
                      else if (value !== node.label)
                        onChange({
                          ...study,
                          map: {
                            ...map,
                            nodes: map.nodes.map((item) =>
                              item.id === node.id
                                ? { ...item, label: value }
                                : item,
                            ),
                          },
                        });
                    }}
                  />
                </label>
                <label>
                  Explicação
                  <textarea
                    maxLength={600}
                    value={extra?.text ?? ""}
                    onChange={(event) =>
                      onChange({
                        ...study,
                        nodeDetails: {
                          ...study.nodeDetails,
                          [node.id]: { ...extra, text: event.target.value },
                        },
                      })
                    }
                  />
                </label>
                {Object.keys(titles).length > 0 && (
                  <label>
                    Material relacionado
                    <select
                      value={extra?.material ?? ""}
                      onChange={(event) =>
                        onChange({
                          ...study,
                          nodeDetails: {
                            ...study.nodeDetails,
                            [node.id]: {
                              text: extra?.text ?? "",
                              material: event.target.value || undefined,
                            },
                          },
                        })
                      }
                    >
                      <option value="">Escolher material</option>
                      {Object.entries(titles).map(([id, title]) => (
                        <option key={id} value={id}>
                          {title}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label>
                  Conectar a
                  <select
                    value={target}
                    onChange={(event) => setTarget(event.target.value)}
                  >
                    <option value="">Escolher conceito</option>
                    {map.nodes
                      .filter(
                        (item) =>
                          item.id !== node.id &&
                          !edges.some(
                            (edge) =>
                              edge.from === node.id && edge.to === item.id,
                          ),
                      )
                      .map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.label}
                        </option>
                      ))}
                  </select>
                </label>
                <button
                  className="crm-secondary"
                  type="button"
                  disabled={
                    !target ||
                    !map.nodes.some(
                      (item) => item.id === target && item.id !== node.id,
                    ) ||
                    edges.some(
                      (edge) => edge.from === node.id && edge.to === target,
                    ) ||
                    map.edges.length >= 120
                  }
                  onClick={() => {
                    onChange({
                      ...study,
                      map: {
                        ...map,
                        edges: [...map.edges, { from: node.id, to: target }],
                      },
                    });
                    setTarget("");
                  }}
                >
                  Criar conexão
                </button>
                <button
                  className="crm-secondary"
                  type="button"
                  onClick={() => {
                    const nodeDetails = { ...study.nodeDetails };
                    delete nodeDetails[node.id];
                    onChange({
                      ...study,
                      nodeDetails,
                      map: {
                        nodes: map.nodes.filter((item) => item.id !== node.id),
                        edges: map.edges.filter(
                          (edge) =>
                            edge.from !== node.id && edge.to !== node.id,
                        ),
                      },
                    });
                  }}
                >
                  Remover nó
                </button>
              </div>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}

export function MindMapPanel({
  study,
  brand,
  titles,
}: {
  study: StudyContent;
  brand: string;
  titles: Record<string, string>;
}) {
  const [expanded, setExpanded] = useState(false);
  return (
    <section className="p08-panel">
      <h2>
        <GitFork size={21} /> Mapa mental
      </h2>
      <p>
        {study.map.nodes.length} conceitos · {study.map.edges.length} conexões
      </p>
      <button
        className="crm-secondary"
        type="button"
        onClick={() => setExpanded(true)}
      >
        <Expand size={17} /> Expandir mapa
      </button>
      {expanded && (
        <div className="p08-map-modal">
          <ProjectDialog
            title="Mapa mental expandido"
            close={() => setExpanded(false)}
          >
            <MapView study={study} brand={brand} titles={titles} />
          </ProjectDialog>
        </div>
      )}
    </section>
  );
}
