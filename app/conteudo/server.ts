import { z } from "zod";
import { radarSeed } from "../../lib/radar-seed";
import { accountScope, canAccessAccount, canAccessBrand, type WorkspaceSession } from "../crm/session";
import type { HubData, Brand, Reference } from "./model";
import { trashEnabled } from "../lixeira/server";

export const reply = (data: unknown, status = 200) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
export const fail = (error: string, status = 400) => reply({ error }, status);
export const uuid = z.string().uuid();
export const text = z.string().trim().max(240);
export const required = text.min(1);
export const version = z.number().int().positive();
export const long = z.string().trim().max(6000);
export const pointer = z.object({ id: uuid, version });
export const maxFile = 15 * 1024 * 1024;
export const fileKinds = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
  "video/mp4",
] as const;
export const fileRef = z.object({
  key: uuid,
  name: required,
  type: z.enum(fileKinds),
  size: z.number().int().min(1).max(maxFile),
});
export const stageKey = (brand: string, member: string, token: string) =>
  "hub/" +
  encodeURIComponent(brand) +
  "/" +
  encodeURIComponent(member) +
  "/" +
  token;
export function sameOrigin(request: Request) {
  return request.headers.get("origin") === new URL(request.url).origin;
}
export function secureUrl(value: string) {
  try {
    const u = new URL(value);
    return u.protocol === "https:" && !u.username && !u.password;
  } catch {
    return false;
  }
}
export { fingerprint } from "../../lib/fingerprint";
export async function brandsFor(session: WorkspaceSession): Promise<Brand[]> {
  const { db } = session;
  const scope = accountScope(session, "a.company");
  const found = await db
    .prepare(
      `SELECT a.company id,c.name, EXISTS(SELECT 1 FROM hub_entries h WHERE h.brand='conta:'||a.company AND h.kind='brand') AS active,
         (SELECT at FROM workspace_archived_clients ac WHERE ac.company=a.company) archivedAt
       FROM crm_accounts a JOIN crm_companies c ON c.id=a.company
       WHERE ${scope.sql} OR EXISTS(SELECT 1 FROM workspace_permissions p
         WHERE p.scope='brand' AND p.member=? AND p.target='conta:'||a.company)
       ORDER BY c.name`,
    )
    .bind(...scope.args, session.id)
    .all<{ id: string; name: string; active: number; archivedAt: string | null }>();
  return [
    ...(await canAccessBrand(session, "eba") ? [{ id: "eba", name: "EBA Growth", active: true }] : []),
    ...found.results.map((b) => ({
      ...b,
      id: "conta:" + b.id,
      active: !!b.active,
    })),
  ];
}

export async function loadHub(session: WorkspaceSession, brandId: string): Promise<HubData | null> {
  const { db, id: me } = session;
  if (!(await canAccessBrand(session, brandId))) return null;
  const company = brandId.startsWith("conta:") ? brandId.slice(6) : "";
  const [hasAccount, hasRadar] = await Promise.all([
    company ? canAccessAccount(session, company) : false,
    canAccessBrand(session, "eba"),
  ]);
  const [brands, snapshot] = await Promise.all([
    brandsFor(session),
    db.batch<Record<string, unknown>>([
      db.prepare("SELECT COALESCE(MAX(version),0) version FROM hub_commands"),
      db.prepare("SELECT id,name FROM crm_members ORDER BY name"),
      db
        .prepare(
          `SELECT kind,id,version,data FROM hub_entries WHERE brand=?1 AND kind NOT IN ('brand','editorialDraft','editorialGuide')
          UNION ALL SELECT d.kind,d.id,d.version,d.data FROM hub_entries d
          WHERE d.brand=?1 AND d.kind IN ('editorialDraft','editorialGuide')
            AND d.version=(SELECT MAX(h.version) FROM hub_entries h WHERE h.brand=d.brand AND h.kind=d.kind AND h.id=d.id)
            AND json_extract(d.data,'$.author')=?2
            AND json_extract(d.data,'$.closed') IS NULL
          ORDER BY version DESC,id`,
        )
        .bind(brandId, me),
      db
        .prepare(
          "SELECT id,data FROM carteira_decisions WHERE company=? ORDER BY version DESC",
        )
        .bind(hasAccount ? company : ""),
      db.prepare(
        "SELECT collection,id,data FROM store_entries WHERE ? AND collection IN ('records','insights')",
      ).bind(Number(hasRadar)),
      db.prepare("SELECT target FROM workspace_archived WHERE scope=? AND kind='piece'").bind(brandId),
    ]),
  ]);
  const brand: Brand | undefined = brands.find((b) => b.id === brandId);
  if (!brand) return null;
  const [revision, members, entries, decisions, radar, archived] = snapshot;
  const unpack = <T>(kind: string) =>
    entries.results
      .filter((r) => r.kind === kind)
      .map(
        (row) =>
          ({
            ...JSON.parse(String(row.data)),
            id: row.id,
            version: row.version,
          }) as T,
      );
  const references = new Map<string, Reference>();
  if (brandId !== "eba")
    for (const row of decisions.results) {
      const id = String(row.id);
      if (references.has("PICO:" + id)) continue;
      const d = JSON.parse(String(row.data));
      references.set("PICO:" + id, {
        id,
        kind: "PICO",
        title: d.action + " · " + d.reason,
        stage: d.stage,
        context: { evidence: d.evidence || "", step: d.step || "" },
      });
    }
  for (const item of hasRadar ? radarSeed.records : [])
    references.set("Radar:" + item.id, {
      id: item.id,
      kind: "Radar",
      title: item.title,
    });
  for (const item of hasRadar ? radarSeed.insights : [])
    references.set("Insight:" + item.id, {
      id: item.id,
      kind: "Insight",
      title: item.title,
    });
  for (const row of radar.results) {
    const d = JSON.parse(String(row.data));
    if (typeof d.title !== "string") continue;
    const id = String(row.id),
      kind = row.collection === "records" ? "Radar" : "Insight";
    references.set(kind + ":" + id, { id, kind, title: d.title });
  }
  return {
    brand,
    brands: brands.filter((entry) => !entry.archivedAt || entry.id === brandId),
    canTrash: session.admin && trashEnabled(),
    archivedPieces: archived.results.map((entry) => String(entry.target)),
    me,
    version: Number(revision.results[0].version),
    members: members.results as HubData["members"],
    directives: unpack("guide"),
    assets: unpack("asset"),
    editions: unpack("edition"),
    pieces: unpack("piece"),
    feedback: unpack("feedback"),
    publications: unpack("publication"),
    results: unpack("result"),
    references: [...references.values()],
    drafts: unpack<NonNullable<HubData["drafts"]>[number]>("editorialDraft"),
    measurements: unpack<NonNullable<HubData["measurements"]>[number]>("editorialMeasurement"),
    guideProgress: unpack<{ done: number[] }>("editorialGuide")[0]?.done || [],
  };
}
