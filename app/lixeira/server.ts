import { env } from "cloudflare:workers";
import type { TrashKind, TrashTarget } from "./model";

export const trashEnabled = () => env.EBA_TRASH_ENABLED === "1";
export const isArchiveConflict = (error: unknown) => String(error).includes("workspace_item_archived");
export const archiveConflictMessage = "O item está na Lixeira. Restaure-o para continuar.";

// Arguments are SQL expressions supplied by the caller. Bind external values separately.
export function activeItem(kind: TrashKind, target: string, scope = "''") {
  return `NOT EXISTS (SELECT 1 FROM workspace_archived archived
    WHERE archived.kind='${kind}' AND archived.scope=${scope} AND archived.target=${target})`;
}
export const activeClient = (company: string) => activeItem("client", company);
export const activeBrand = (brand: string) =>
  `NOT EXISTS (SELECT 1 FROM workspace_archived_clients archived WHERE archived.brand=${brand})`;

export async function isBrandArchived(db: D1Database, brand: string) {
  return !!(await db.prepare("SELECT 1 FROM workspace_archived_clients WHERE brand=?").bind(brand).first());
}

export async function itemArchived(db: D1Database, { kind, scope, target }: TrashTarget) {
  return !!(await db.prepare("SELECT 1 FROM workspace_archived WHERE kind=? AND scope=? AND target=?")
    .bind(kind, scope, target).first());
}
