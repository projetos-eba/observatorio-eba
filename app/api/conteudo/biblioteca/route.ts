import { z } from "zod";
import { readJsonRequest } from "../../../../lib/http-body";
import { fingerprint, reply, stageKey } from "../../../conteudo/server";
import {
  fold,
  kinds,
  profiles,
  type CatalogItem,
  type MaterialData,
  type Script,
} from "../../../conteudo/biblioteca/model";
import {
  access,
  activeMaterial,
  errorReply,
  idSchema,
  latestRows,
  LibraryError,
  material,
  refSchema,
  requireReviewed,
  reviewStatusColumn,
  saveMaterial,
  segmentSchema,
  urlSchema,
} from "../../../conteudo/biblioteca/server";
import type { Asset } from "../../../conteudo/model";
import { activeItem, itemArchived, trashEnabled } from "../../../lixeira/server";

import { externalVideo, type RelatedVideo } from "../../../conteudo/biblioteca/video-source";
import { readProject } from "../../../projetos/server";

export const dynamic = "force-dynamic";
const catalogColumns = `m.id,m.title,m.kind,m.profile,m.version,json_extract(data,'$.topic') topic,
  coalesce(json_extract(data,'$.study.tags'),json_extract(data,'$.tags'),json_extract(data,'$.knowledge.tags'),'[]') tagJson,${reviewStatusColumn} reviewStatus,
  substr(coalesce(nullif(json_extract(data,'$.note'),''),json_extract(data,'$.segments[0].text'),''),1,720) excerpt,
  CASE WHEN json_type(data,'$.cover')='object' THEN 'cover'
    WHEN json_extract(data,'$.media.mime') LIKE 'image/%' THEN 'image' ELSE '' END preview`;
type CatalogRow = Omit<CatalogItem,"tags" | "position"> & { tagJson:string; positionJson?:string };
type RelatedRow = CatalogRow & { sourceUrl: string | null; mime: string | null };
function catalogItem(row: CatalogRow): CatalogItem {
  return {
    id: row.id, title: row.title, kind: row.kind, profile: row.profile, version: row.version,
    topic: row.topic, reviewStatus: row.reviewStatus, excerpt: row.excerpt, preview: row.preview,
    tags: JSON.parse(row.tagJson),
    ...(row.positionJson ? { position: JSON.parse(row.positionJson), readingVersion: row.readingVersion } : {}),
  };
}
export async function GET(req: Request) {
  try {
    const { db, brand, query, session } = await access(req);
    if (query.has("selecionado")) {
      const ids = z.array(idSchema).min(1).max(5).parse(query.getAll("selecionado"));
      const { results } = await db.prepare(`SELECT target FROM workspace_archived
        WHERE scope=? AND kind='material' AND target IN (SELECT value FROM json_each(?))`)
        .bind(brand, JSON.stringify(ids)).all<{ target: string }>();
      return reply({ archived: results.map((row) => row.target) });
    }
    if (query.has("id")) {
      const item = await material(
        db,
        brand,
        idSchema.parse(query.get("id")),
        Number(query.get("versao")) || undefined,
      );
      const directLinks = [...new Set([...item.related,
        ...Object.values(item.study?.nodeDetails ?? {}).flatMap(node => node.material ? [node.material] : []),
      ])];
      const { results: related } = await db.prepare(
        `SELECT ${catalogColumns}, json_extract(m.data,'$.url') sourceUrl,
          json_extract(m.data,'$.media.mime') mime
          FROM creative_materials m WHERE m.brand=? AND ${latestRows} AND ${activeItem("material","m.id","m.brand")}
          AND (m.id IN (SELECT value FROM json_each(?)) OR EXISTS(SELECT 1 FROM json_each(m.data,'$.related') WHERE value=?))
          AND m.id<>? ORDER BY (kind='Estudo'),title LIMIT 40`,
      ).bind(brand, JSON.stringify(directLinks), item.id, item.id)
        .all<RelatedRow>();
      let relatedVideo: RelatedVideo | undefined;
      for (const id of [...directLinks, ...related.filter(row => row.kind === "Vídeo").map(row => row.id)]) {
        const candidate = related.find(row => row.id === id);
        if (!candidate || candidate.reviewStatus === "pending_review") continue;
        const ref = { id, version: candidate.version, title: candidate.title };
        if (candidate.mime?.startsWith("video/")) {
          relatedVideo = { ...ref, kind: "stored", cover: candidate.preview === "cover" };
        } else if (candidate.sourceUrl && externalVideo(candidate.sourceUrl)) {
          relatedVideo = { ...ref, kind: "external", url: candidate.sourceUrl };
        }
        if (relatedVideo) break;
      }
      const uses = await db
        .prepare(
          "SELECT e.id,e.version,json_extract(e.data,'$.title') title FROM hub_entries e WHERE e.brand=? AND e.kind='edition' AND EXISTS(SELECT 1 FROM json_each(e.data,'$.library') r WHERE json_extract(r.value,'$.id')=? AND json_extract(r.value,'$.version')=?) ORDER BY e.version DESC LIMIT 30",
        )
        .bind(brand, item.id, item.version)
        .all();
      const capture = await db
        .prepare(
          "SELECT state,output FROM creative_jobs WHERE brand=? AND provider='local' AND json_extract(input,'$.refs[0].id')=? ORDER BY created DESC LIMIT 1",
        )
        .bind(brand, item.id)
        .first();
      return reply({
        item,
        archived: await itemArchived(db, { kind: "material", scope: brand, target: item.id }),
        canTrash: session.admin && trashEnabled(),
        canEditKnowledge: session.admin,
        canReview: session.admin && item.knowledge?.status === "pending_review" && !query.has("versao"),
        related: related.map(catalogItem),
        relatedVideo,
        uses: uses.results,
        capture: capture?.state,
      });
    }
    const term = fold((query.get("q") || "").trim().slice(0, 120)),
      kind = query.get("tipo") || "",
      profile = query.get("perfil") || "",
      topic = query.get("tema") || "";
    const page = z.coerce
      .number()
      .int()
      .min(1)
      .max(10000)
      .parse(query.get("pagina") || 1);
    const shelf = query.get("acesso") || "";
    const collection = idSchema.optional().parse(query.get("colecao") || undefined);
    const project = idSchema.optional().parse(query.get("projeto") || undefined);
    if (project) {
      try { await readProject(session,project,"active"); }
      catch { throw new LibraryError("Projeto indisponível.",404); }
    }
    const bookJoin = shelf === "favoritos" || shelf === "recentes"
      ? " JOIN workspace_bookmarks b ON b.member=? AND b.kind='material' AND b.scope=m.brand AND b.target=m.id"
      : "";
    const readingJoin = shelf === "continuar" || shelf === "depois"
      ? " JOIN library_reading r ON r.member=? AND r.brand=m.brand AND r.id=m.id"
      : "";
    const shelfFilter = {
      favoritos:" AND b.favorite=1", recentes:" AND b.opened<>''", depois:" AND r.version=0 AND r.later=1",
      continuar:` AND r.version>0 AND r.completed=0 AND r.position<>'' AND NOT EXISTS(
        SELECT 1 FROM library_reading newer WHERE newer.member=r.member AND newer.brand=r.brand AND newer.id=r.id AND newer.version>0
          AND (newer.position<>'' OR newer.completed=1) AND (newer.updated>r.updated OR newer.updated=r.updated AND newer.version>r.version))`,
    }[shelf] ?? "";
    const filter =
      " FROM creative_materials m" + bookJoin + readingJoin + " WHERE m.brand=? AND " +
      latestRows + " AND " + activeItem("material", "m.id", "m.brand") +
      " AND instr(m.search,?)>0 AND (?='' OR m.kind=?) AND (?='' OR m.profile=? OR m.profile='Antonio e EBA Web') AND (?='' OR json_extract(m.data,'$.topic')=?)" +
      shelfFilter + (collection ? ` AND EXISTS(SELECT 1 FROM library_collection_entries ce JOIN library_collections c ON c.id=ce.collection
        WHERE c.id=? AND c.member=? AND c.brand=m.brand AND c.archived=0 AND ce.target=m.id)` : "") +
      (project ? ` AND EXISTS(SELECT 1 FROM project_links pl WHERE pl.project=? AND pl.kind='material' AND pl.scope=m.brand AND pl.target=m.id AND pl.linked=1)` : "") +
      (query.get("disponiveis") === "1" ? ` AND coalesce(${reviewStatusColumn},'')<>'pending_review'` : "");
    const params = [...(bookJoin || readingJoin ? [session.id] : []),brand,term,kind,kind,profile,profile,topic,topic,
      ...(collection ? [collection,session.id] : []),...(project ? [project] : [])];
    const shelfSort = shelf === "recentes" ? "b.opened DESC,m.id" : readingJoin ? "r.updated DESC,m.id" : "";
    const sort = shelfSort || (
      query.get("ordem") === "novos"
        ? "m.created DESC,m.title,m.id"
        : query.get("ordem") === "titulo"
          ? "m.title COLLATE NOCASE,m.id"
          : kind === "Pauta" && !term
            ? "m.id,m.title"
            : "(lower(m.id)=?) DESC,(m.kind IN ('Vídeo','PDF') AND ?='') DESC,(instr(lower(m.title),?)>0) DESC,m.title,m.id");
    const [rows, count] = await Promise.all([
      db
        .prepare(
          "SELECT " +
            catalogColumns + (shelf==="continuar" ? ",r.position positionJson,r.version readingVersion" : "") +
            filter +
            " ORDER BY " +
            sort +
            " LIMIT 24 OFFSET ?",
        )
        .bind(
          ...params,
          ...(sort.startsWith("(") ? [term, term, term] : []),
          (page - 1) * 24,
        )
        .all<CatalogRow>(),
      db
        .prepare("SELECT count(*) total" + filter)
        .bind(...params)
        .first<{ total: number }>(),
    ]);
    return reply({
      items: rows.results.map(catalogItem),
      total: count?.total || 0,
      next: page * 24 < (count?.total || 0),
    });
  } catch (e) {
    return errorReply(e);
  }
}
const edit = z.object({
  id: idSchema,
  version: z.number().int().nonnegative(),
  title: z.string().trim().min(1).max(240),
  kind: z.enum(kinds),
  profile: z.union([z.enum(profiles), z.literal("")]),
  byline: z.string().trim().max(240),
  topic: z.string().trim().max(100).optional(),
  tags: z.array(z.string().trim().min(1).max(64)).max(30).optional(),
  note: z.string().max(64000),
  url: urlSchema,
  segments: z.array(segmentSchema).max(300).optional(),
  appendSegment: segmentSchema.optional(),
  related: z.array(idSchema).max(100).optional(),
  upload: z.string().uuid().optional(),
  asset: refSchema.optional(),
  experiment: z
    .record(
      z.enum([
        "a24",
        "b24",
        "a7",
        "b7",
        "decision",
        "source",
        "publicationA",
        "publicationB",
        "objective",
        "metric",
        "variable",
        "variantA",
        "variantB",
        "constants",
      ]),
      z.string().max(2000),
    )
    .optional(),
  script: z
    .object({
      fields: z.record(z.string().max(6000)),
      scenes: z
        .array(
          z.object({
            title: z.string().max(200),
            seconds: z.number().int().min(0).max(3600).nullable(),
            speech: z.string().max(1500),
            image: z.string().max(1500),
            imageA: z.string().max(1000),
            imageB: z.string().max(1000),
            overlay: z.string().max(800),
            audio: z.string().max(800),
            assets: z.string().max(800),
          }),
        )
        .min(1)
        .max(12),
    })
    .optional(),
});
export async function POST(req: Request) {
  try {
    const { db, brand, session } = await access(req);
    const raw = await readJsonRequest(req, 200000);
    if (raw && typeof raw === "object" && "action" in raw && raw.action === "revisar-muse") {
      if (!session.admin) throw new LibraryError("Acesso administrativo necessário.", 403);
      const ref = refSchema.parse(raw);
      const { id, version, title, kind, profile, ...data } = await activeMaterial(db, brand, ref.id);
      if (version !== ref.version || data.knowledge?.status !== "pending_review")
        throw new LibraryError("Reabra a versão atual para revisar o material.", 409);
      data.knowledge = { ...data.knowledge, status: "approved", reviewedBy: session.id, reviewedAt: new Date().toISOString() };
      return reply(await saveMaterial(db, brand, session.id, { id, version, title, kind, profile }, data, version));
    }
    const legacy = z
      .object({
        action: z.literal("conferir-progresso"),
        entries: z
          .array(
            z.object({
              day: z.number().int().min(1).max(30),
              status: z.enum(["planejada", "producao", "publicada"]),
            }),
          )
          .max(30),
      })
      .safeParse(raw);
    if (legacy.success) {
      if (brand !== "eba" || !session.admin)
        throw new LibraryError(
          "Conferência disponível para a administração da EBA.",
          403,
        );
      for (const entry of legacy.data.entries) {
        const m = await material(
          db,
          brand,
          "DIA-" + String(entry.day).padStart(2, "0"),
        );
        if (m.legacyStatus === entry.status) continue;
        const { id, version, title, kind, profile, ...data } = m;
        await saveMaterial(
          db,
          brand,
          session.id,
          { id, version, title, kind, profile },
          { ...data, legacyStatus: entry.status },
          version,
        );
      }
      return reply({ reviewed: legacy.data.entries.length });
    }
    const build = z
      .object({
        action: z.literal("montar"),
        pauta: refSchema,
        formato: refSchema,
      })
      .safeParse(raw);
    if (build.success) {
      const day = requireReviewed(await activeMaterial(
        db,
        brand,
        build.data.pauta.id,
        build.data.pauta.version,
      ));
      const format = requireReviewed(await activeMaterial(
        db,
        brand,
        build.data.formato.id,
        build.data.formato.version,
      ));
      if (day.kind !== "Pauta" || format.kind !== "Formato")
        throw new LibraryError("Escolha uma pauta e um formato criativo.");
      const exists = await db
        .prepare(
          "SELECT id,version FROM creative_materials m WHERE brand=? AND kind='Roteiro' AND " + activeItem("material", "m.id", "m.brand") + " AND " +
            latestRows +
            " AND EXISTS(SELECT 1 FROM json_each(m.data,'$.related') WHERE value=?) AND EXISTS(SELECT 1 FROM json_each(m.data,'$.related') WHERE value=?) ORDER BY version DESC LIMIT 1",
        )
        .bind(brand, day.id, format.id)
        .first();
      if (exists) return reply(exists);
      const id =
        "ROT-" +
        (await fingerprint(JSON.stringify([day.id, format.id]))).slice(0, 24);
      const title = day.title + " · " + format.title;
      const scenes = format.segments.slice(1, 13).map((s, i) => {
        const [title, ...cue] = s.text.split(" · ");
        return {
          title,
          seconds: null,
          speech: i === 0 ? day.segments[0]?.text || "" : "",
          image: cue.join(" · "),
          imageA: "",
          imageB: "",
          overlay: "",
          audio: "",
          assets: "",
        };
      });
      if (!scenes.length)
        scenes.push({
          title: "Abertura",
          seconds: null,
          speech: day.segments[0]?.text || "",
          image: "",
          imageA: "",
          imageB: "",
          overlay: "",
          audio: "",
          assets: "",
        });
      const data: MaterialData = {
        note: day.note,
        url: "",
        byline: "",
        related: [
          day.id,
          format.id,
          ...new Set([...day.related, ...format.related]),
        ],
        segments: [],
        script: {
          fields: {
            title,
            opening: day.segments[0]?.text || "",
            shot: "",
            caption: "",
            question: "",
            evidence: "",
            turn: "",
            delivery: day.note,
            cta: day.segments[1]?.text || "",
          },
          scenes,
          experiment: {},
        },
      };
      return reply(
        await saveMaterial(
          db,
          brand,
          session.id,
          { id, title, version: 1, kind: "Roteiro", profile: day.profile },
          data,
          0,
        ),
        201,
      );
    }
    const input = edit.parse(raw);
    const prior = input.version
      ? await activeMaterial(db, brand, input.id, input.version)
      : null;
    const data: MaterialData = {
      note: input.note,
      url: input.url,
      byline: input.byline,
      topic: input.topic ?? prior?.topic,
      tags: input.tags ?? prior?.tags,
      segments: input.segments || prior?.segments || [],
      related: input.related || prior?.related || [],
    };
    if (input.appendSegment)
      data.segments = [...data.segments, input.appendSegment];
    if (prior) {
      for (const key of [
        "media",
        "cover",
        "asset",
        "script",
        "sourceHash",
        "legacyStatus",
        "knowledge",
        "study",
      ] as const)
        if (prior[key]) Object.assign(data, { [key]: prior[key] });
    }
    for (const id of new Set(input.related || []))
      await material(db, brand, id);
    if (input.asset) {
      const row = await db
        .prepare(
          "SELECT data FROM hub_entries WHERE brand=? AND id=? AND version=? AND kind='asset'",
        )
        .bind(brand, input.asset.id, input.asset.version)
        .first<{ data: string }>();
      if (!row) throw new LibraryError("Ativo indisponível.", 404);
      const asset = JSON.parse(row.data) as Asset;
      data.asset = input.asset;
      data.url = asset.url;
      if (asset.file)
        data.media = {
          mime: asset.file.type,
          size: asset.file.size,
          name: asset.file.name,
          key: stageKey(brand, asset.fileOwner, asset.file.key),
        };
    }
    if (input.upload) {
      const row = await db
        .prepare(
          "SELECT objectKey key,mime,size,name FROM creative_uploads WHERE id=? AND brand=? AND member=? AND ready=1",
        )
        .bind(input.upload, brand, session.id)
        .first<NonNullable<MaterialData["media"]>>();
      if (!row) throw new LibraryError("Conclua o envio do arquivo.");
      data.media = row;
    }
    if (input.experiment || input.script) {
      if (!data.script) throw new LibraryError("Roteiro indisponível.");
      const readings = { ...data.script.experiment, ...input.experiment };
      for (const [day, week, publication] of [
        ["a24", "a7", "publicationA"],
        ["b24", "b7", "publicationB"],
      ] as const) {
        if (
          (readings[day] || readings[week]) &&
          (!readings.source || !readings[publication])
        )
          throw new LibraryError(
            "Informe a publicação da variante e a fonte das leituras.",
          );
      }
      for (const variant of ["publicationA", "publicationB"] as const) {
        const id = input.experiment?.[variant];
        if (!id || id === data.script.experiment[variant]) continue;
        const found = await db
          .prepare(
            `SELECT 1 FROM hub_entries p WHERE p.brand=? AND p.kind='publication' AND p.id=? AND json_extract(p.data,'$.published')<>''
              AND ${activeItem("piece", "json_extract(p.data,'$.piece')", "p.brand")} LIMIT 1`,
          )
          .bind(brand, id)
          .first();
        if (!found)
          throw new LibraryError(
            "Selecione uma publicação confirmada desta marca.",
          );
      }
      data.script = {
        ...data.script,
        ...input.script,
        experiment: { ...data.script.experiment, ...input.experiment },
      } as Script;
    }
    const saved = await saveMaterial(
      db,
      brand,
      session.id,
      input,
      data,
      input.version,
    );
    const social =
      data.url &&
      /(^|\.)(youtube\.com|youtu\.be|instagram\.com|tiktok\.com|facebook\.com)$/.test(
        new URL(data.url).hostname,
      );
    if (
      (data.media?.mime === "application/pdf" && input.upload) ||
      (input.kind === "Artigo" &&
        data.url &&
        !social &&
        prior?.url !== data.url)
    ) {
      const raw = JSON.stringify({ operation: "capturar", refs: [saved] });
      const now = new Date().toISOString();
      await db
        .prepare(
          "INSERT OR IGNORE INTO creative_jobs(id,brand,fingerprint,provider,month,member,reserved,state,input,created,updated) VALUES(?,?,?,'local',?,?,0,'queued',?,?,?)",
        )
        .bind(
          crypto.randomUUID(),
          brand,
          await fingerprint(raw),
          now.slice(0, 7),
          session.id,
          raw,
          now,
          now,
        )
        .run();
    }
    return reply(saved, input.version ? 200 : 201);
  } catch (e) {
    return errorReply(e);
  }
}
