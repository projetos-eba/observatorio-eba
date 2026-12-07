export const trashKinds = ["client", "piece", "material", "note", "capture"] as const;
export type TrashKind = (typeof trashKinds)[number];

export const trashLabels: Record<TrashKind, string> = {
  client: "Cliente",
  piece: "Conteúdo",
  material: "Material",
  note: "Anotação",
  capture: "Captura",
};

export const personalTrash = (kind: TrashKind) => kind === "note" || kind === "capture";
export const canPurgeKind = (kind: TrashKind) => personalTrash(kind) || kind === "material";

export type TrashTarget = { kind: TrashKind; scope: string; target: string };
export type TrashState = {
  revision: number;
  entityVersion: number;
  archived: boolean;
};
export type TrashImpact = { label: string; count: number };
export type TrashPreview = TrashState & { title: string; impact: TrashImpact[]; files?: number; bytes?: number; blocked?: string };
export type TrashEntry = TrashTarget & TrashState & {
  command: string;
  title: string;
  brandName: string;
  at: string;
  author: string;
  parentArchived: boolean;
  purgePending?: boolean;
};

export function trashItemHref({ kind, scope, target }: TrashTarget) {
  if (personalTrash(kind)) return "/lixeira";
  if (kind === "client") return "/carteira?" + new URLSearchParams({ vista: "contas", conta: target });
  return "/conteudo?" + new URLSearchParams({ marca: scope, vista: kind === "piece" ? "editorial" : "biblioteca", id: target });
}
