export const trashKinds = ["client", "piece", "material"] as const;
export type TrashKind = (typeof trashKinds)[number];

export const trashLabels: Record<TrashKind, string> = {
  client: "Cliente",
  piece: "Conteúdo",
  material: "Material",
};

export type TrashTarget = { kind: TrashKind; scope: string; target: string };
export type TrashState = {
  revision: number;
  entityVersion: number;
  archived: boolean;
};
export type TrashImpact = { label: string; count: number };
export type TrashPreview = TrashState & { title: string; impact: TrashImpact[] };
export type TrashEntry = TrashTarget & TrashState & {
  command: string;
  title: string;
  brandName: string;
  at: string;
  author: string;
  parentArchived: boolean;
};

export function trashItemHref({ kind, scope, target }: TrashTarget) {
  if (kind === "client") return "/carteira?" + new URLSearchParams({ vista: "contas", conta: target });
  return "/conteudo?" + new URLSearchParams({ marca: scope, vista: kind === "piece" ? "editorial" : "biblioteca", id: target });
}
