import { z } from "zod";
import { readJsonRequest } from "../../../../../lib/http-body";
import { changeLink, readProject } from "../../../../projetos/server";
import { projectAccess } from "../../../../projetos/access";
import { activeItem } from "../../../../lixeira/server";
import { reply } from "../../../../conteudo/server";
import {
  access,
  activeMaterial,
  errorReply,
  idSchema,
  latestRows,
  LibraryError,
  saveMaterial,
  urlSchema,
} from "../../../../conteudo/biblioteca/server";
import {
  contentFor,
  filledBlocks,
  studyDraft,
  type ReadingPosition,
} from "../../../../conteudo/biblioteca/study";
import type { MaterialData } from "../../../../conteudo/biblioteca/model";

export const dynamic = "force-dynamic";
const version = z.number().int().positive();
const revision = z.number().int().nonnegative();
const position = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("section"), value: idSchema }),
  z.object({ kind: z.literal("pdf"), value: z.number().int().min(1).max(200) }),
  z.object({ kind: z.literal("video"), value: z.number().min(0).max(86400) }),
]);
const command = z.discriminatedUnion("action", [
  z.object({ action: z.literal("later"), id: idSchema, on: z.boolean() }),
  z.object({
    action: z.literal("position"),
    id: idSchema,
    version,
    position,
    progress: z.number().int().min(0).max(99),
  }),
  z.object({
    action: z.literal("complete"),
    id: idSchema,
    version,
    on: z.boolean(),
  }),
  z.object({
    action: z.literal("check"),
    id: idSchema,
    version,
    check: idSchema,
    on: z.boolean(),
  }),
  z.object({
    action: z.literal("draft"),
    id: idSchema,
    base: revision,
    revision,
    data: studyDraft,
  }),
  z.object({
    action: z.literal("publish"),
    id: idSchema,
    base: revision,
    revision,
  }),
  z.object({
    action: z.literal("restore"),
    id: idSchema,
    version,
    head: version,
  }),
  z.object({
    action: z.literal("collection"),
    id: z.string().uuid(),
    title: z.string().trim().min(1).max(80),
    archived: z.boolean().default(false),
  }),
  z.object({
    action: z.literal("collect"),
    collection: z.string().uuid(),
    id: idSchema,
    on: z.boolean(),
  }),
]);

const safeConflict = () =>
  new LibraryError(
    "Os dados mudaram. Reabra para continuar com a versão atual.",
    409,
  );
const active = activeItem("material", "m.id", "m.brand");

export async function GET(req: Request) {
  try {
    const { db, brand, query, session } = await access(req);
    if (!query.has("id")) {
      const scope = projectAccess(session, "p", "active");
      const [collections, drafts, projects, topics] = await db.batch([
        db
          .prepare(
            "SELECT id,title FROM library_collections WHERE member=? AND brand=? AND archived=0 ORDER BY title,id",
          )
          .bind(session.id, brand),
        db
          .prepare(
            `SELECT d.id, d.base, json_extract(d.data,'$.title') title FROM library_drafts d
          WHERE d.member=? AND d.brand=? AND d.published=0 AND (d.base=0 OR EXISTS(SELECT 1 FROM creative_materials m WHERE m.id=d.id AND m.brand=d.brand AND ${active}))
          ORDER BY d.updated DESC,d.id LIMIT 50`,
          )
          .bind(session.id, brand),
        db
          .prepare(
            `SELECT p.id,p.title FROM projects p WHERE ${scope.sql}
          AND EXISTS(SELECT 1 FROM project_links pl JOIN creative_materials m ON m.brand=pl.scope AND m.id=pl.target
            WHERE pl.project=p.id AND pl.kind='material' AND pl.scope=? AND pl.linked=1 AND ${active})
          ORDER BY p.title,p.id LIMIT 50`,
          )
          .bind(...scope.args, brand),
        db
          .prepare(
            `SELECT DISTINCT json_extract(m.data,'$.topic') title FROM creative_materials m
          WHERE m.brand=? AND ${latestRows} AND ${active} AND coalesce(json_extract(m.data,'$.topic'),'')<>'' ORDER BY title LIMIT 30`,
          )
          .bind(brand),
      ]);
      return reply({
        collections: collections.results,
        drafts: drafts.results,
        projects: projects.results,
        topics: topics.results,
      });
    }
    const id = idSchema.parse(query.get("id"));
    if (query.has("rascunho")) {
      const row = await db
        .prepare(
          "SELECT id,base,revision,data FROM library_drafts WHERE member=? AND brand=? AND id=? AND published=0",
        )
        .bind(session.id, brand, id)
        .first<{ id: string; base: number; revision: number; data: string }>();
      if (row?.base) await activeMaterial(db, brand, id);
      return reply({
        draft: row
          ? { ...row, data: studyDraft.parse(JSON.parse(row.data)) }
          : null,
      });
    }
    const v = version.parse(Number(query.get("versao")));
    await activeMaterial(db, brand, id, v);
    const [row, later, versions, collections] = await Promise.all([
      db
        .prepare(
          "SELECT position,progress,completed,checks FROM library_reading WHERE member=? AND brand=? AND id=? AND version=?",
        )
        .bind(session.id, brand, id, v)
        .first<{
          position: string;
          progress: number;
          completed: number;
          checks: string;
        }>(),
      db
        .prepare(
          "SELECT later FROM library_reading WHERE member=? AND brand=? AND id=? AND version=0",
        )
        .bind(session.id, brand, id)
        .first<number>("later"),
      db
        .prepare(
          "SELECT version,created FROM creative_materials WHERE brand=? AND id=? ORDER BY version DESC LIMIT 100",
        )
        .bind(brand, id)
        .all(),
      db
        .prepare(
          `SELECT c.id,c.title, EXISTS(SELECT 1 FROM library_collection_entries i WHERE i.collection=c.id AND i.target=?) selected
        FROM library_collections c WHERE c.member=? AND c.brand=? AND c.archived=0 ORDER BY c.title,c.id`,
        )
        .bind(id, session.id, brand)
        .all(),
    ]);
    return reply({
      later: !!later,
      position: row?.position
        ? (JSON.parse(row.position) as ReadingPosition)
        : null,
      progress: row?.progress ?? 0,
      completed: !!row?.completed,
      checks: row ? JSON.parse(row.checks) : {},
      versions: versions.results,
      collections: collections.results,
    });
  } catch (error) {
    return errorReply(error);
  }
}

export async function POST(req: Request) {
  try {
    const { db, brand, session } = await access(req);
    const input = command.parse(await readJsonRequest(req, 300000));
    const now = new Date().toISOString();
    if (input.action === "collection") {
      const result = await db
        .prepare(
          `INSERT INTO library_collections(id,member,brand,title,archived) VALUES(?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET title=excluded.title,archived=excluded.archived
        WHERE member=excluded.member AND brand=excluded.brand`,
        )
        .bind(input.id, session.id, brand, input.title, Number(input.archived))
        .run();
      if (!result.meta.changes)
        throw new LibraryError("Coleção indisponível.", 404);
      return reply({ ok: true });
    }
    if (input.action === "draft") {
      if (input.base) await activeMaterial(db, brand, input.id, input.base);
      const data = JSON.stringify(input.data);
      const result = input.revision
        ? await db
            .prepare(
              `UPDATE library_drafts SET data=?,revision=revision+1,updated=? WHERE member=? AND brand=? AND id=? AND base=? AND revision=? AND published=0`,
            )
            .bind(
              data,
              now,
              session.id,
              brand,
              input.id,
              input.base,
              input.revision,
            )
            .run()
        : await db
            .prepare(
              `INSERT INTO library_drafts(member,brand,id,base,revision,data,updated) VALUES(?,?,?,?,1,?,?)
          ON CONFLICT(member,brand,id) DO UPDATE SET base=excluded.base,revision=1,data=excluded.data,updated=excluded.updated,published=0
          WHERE published>0 AND published<=excluded.base`,
            )
            .bind(session.id, brand, input.id, input.base, data, now)
            .run();
      if (!result.meta.changes) {
        const row = await db
          .prepare(
            "SELECT revision,base,data FROM library_drafts WHERE member=? AND brand=? AND id=?",
          )
          .bind(session.id, brand, input.id)
          .first<{ revision: number; base: number; data: string }>();
        if (
          row?.base === input.base &&
          row.revision === input.revision + 1 &&
          row.data === data
        )
          return reply({ revision: row.revision });
        throw safeConflict();
      }
      return reply({ revision: input.revision + 1 });
    }
    if (input.action === "publish") {
      const row = await db
        .prepare(
          "SELECT base,data,published FROM library_drafts WHERE member=? AND brand=? AND id=? AND base=? AND revision=?",
        )
        .bind(session.id, brand, input.id, input.base, input.revision)
        .first<{ base: number; data: string; published: number }>();
      if (!row) throw safeConflict();
      if (row.published) {
        await activeMaterial(db, brand, input.id, row.published);
        return reply({ id: input.id, version: row.published });
      }
      const draft = studyDraft.parse(JSON.parse(row.data));
      if (!draft.title.trim())
        throw new LibraryError("Informe o título do material.");
      const blocks = filledBlocks(draft.study).map((block) => ({
        ...block,
        checks: block.checks?.filter((check) => check.label.trim()),
      }));
      if (!blocks.length && !draft.url && !draft.study.map.nodes.length)
        throw new LibraryError(
          "Adicione conteúdo ou uma fonte antes de publicar.",
        );
      if (blocks.some((block) => block.evidence === "validated" && !block.url))
        throw new LibraryError(
          "Informe o link da evidência para cada aprendizado validado.",
        );
      const prior = row.base
        ? await activeMaterial(db, brand, input.id, row.base)
        : undefined;
      const { study, topic, url, related, byline } = draft;
      urlSchema.parse(url);
      for (const block of blocks) if (block.url) urlSchema.parse(block.url);
      const references = [
        ...new Set([
          ...related,
          ...Object.values(study.nodeDetails).flatMap((node) =>
            node.material ? [node.material] : [],
          ),
        ]),
      ];
      const oldRefs = new Set([
        ...(prior?.related ?? []),
        ...Object.values(prior?.study?.nodeDetails ?? {}).flatMap((node) =>
          node.material ? [node.material] : [],
        ),
      ]);
      for (const id of references) {
        if (id === input.id)
          throw new LibraryError("Escolha outro material como referência.");
        if (!oldRefs.has(id)) await activeMaterial(db, brand, id);
      }
      const data: MaterialData = {
        note:
          blocks.find((block) => block.kind === "summary")?.text.trim() ?? "",
        url,
        related: [...new Set(related)],
        byline,
        topic,
        segments: prior?.segments ?? [],
        study: { ...study, blocks, tags: [...new Set(study.tags)] },
      };
      if (prior) {
        for (const key of [
          "media",
          "cover",
          "asset",
          "script",
          "sourceHash",
          "legacyStatus",
          "knowledge",
        ] as const) {
          if (prior[key]) Object.assign(data, { [key]: prior[key] });
        }
        if (
          prior.knowledge &&
          !session.admin &&
          prior.knowledge.status === "approved"
        )
          throw new LibraryError(
            "A edição de um material Muse aprovado exige acesso administrativo.",
            403,
          );
      }
      if (draft.project) {
        try {
          await readProject(session, draft.project, "active");
        } catch {
          throw new LibraryError(
            "Projeto indisponível. Remova o vínculo e publique novamente.",
            409,
          );
        }
      }
      const ref = await saveMaterial(
        db,
        brand,
        session.id,
        {
          id: input.id,
          version: row.base,
          title: draft.title.trim(),
          kind: draft.kind,
          profile: draft.profile,
        },
        data,
        row.base,
        { draft: { revision: input.revision } },
      );
      if (draft.project) {
        try {
          await changeLink(session, {
            project: draft.project,
            record: { kind: "material", scope: brand, id: input.id },
            linked: true,
            revision: 0,
            command: input.id,
          });
        } catch {
          throw new LibraryError(
            "O material foi publicado. Confira o vínculo com o projeto no Espaço de contexto.",
            409,
          );
        }
      }
      await db
        .prepare(
          "UPDATE library_drafts SET published=? WHERE member=? AND brand=? AND id=? AND revision=?",
        )
        .bind(ref.version, session.id, brand, input.id, input.revision)
        .run();
      return reply(ref);
    }
    if (input.action === "restore") {
      const head = await activeMaterial(db, brand, input.id);
      if (head.version !== input.head || head.version === input.version)
        throw safeConflict();
      const { id, version, title, kind, profile, ...data } =
        await activeMaterial(db, brand, input.id, input.version);
      if (data.knowledge || head.knowledge) {
        if (!session.admin)
          throw new LibraryError(
            "A revisão de material Muse exige acesso administrativo.",
            403,
          );
        if (
          head.knowledge?.status === "pending_review" &&
          data.knowledge?.status !== "pending_review"
        )
          throw new LibraryError(
            "Conclua a revisão pendente antes de restaurar esta versão.",
            409,
          );
      }
      return reply(
        await saveMaterial(
          db,
          brand,
          session.id,
          { id, version, title, kind, profile },
          data,
          input.head,
        ),
      );
    }
    const item = await activeMaterial(
      db,
      brand,
      input.id,
      "version" in input ? input.version : undefined,
    );
    if (input.action === "collect") {
      const collection = await db
        .prepare(
          "SELECT id FROM library_collections WHERE id=? AND member=? AND brand=? AND archived=0",
        )
        .bind(input.collection, session.id, brand)
        .first();
      if (!collection) throw new LibraryError("Coleção indisponível.", 404);
      await (
        input.on
          ? db.prepare(
              "INSERT OR IGNORE INTO library_collection_entries(collection,target) VALUES(?,?)",
            )
          : db.prepare(
              "DELETE FROM library_collection_entries WHERE collection=? AND target=?",
            )
      )
        .bind(input.collection, input.id)
        .run();
      return reply({ ok: true });
    }
    const itemVersion = "version" in input ? input.version : 0;
    const args = [session.id, brand, input.id, itemVersion, now] as const;
    const insert =
      "INSERT INTO library_reading(member,brand,id,version,updated";
    const conflict =
      " ON CONFLICT(member,brand,id,version) DO UPDATE SET updated=excluded.updated,";
    if (input.action === "later") {
      await db
        .prepare(
          insert +
            ",later) VALUES(?,?,?,?,?,?)" +
            conflict +
            "later=excluded.later",
        )
        .bind(...args, Number(input.on))
        .run();
    } else if (input.action === "complete") {
      await db
        .prepare(
          insert +
            ",completed) VALUES(?,?,?,?,?,?)" +
            conflict +
            "completed=excluded.completed",
        )
        .bind(...args, Number(input.on))
        .run();
    } else if (input.action === "position") {
      const { position: at } = input;
      const valid =
        at.kind === "section"
          ? filledBlocks(
              contentFor(item) ?? {
                blocks: [],
                tags: [],
                map: { nodes: [], edges: [] },
                nodeDetails: {},
              },
            ).some((block) => block.id === at.value)
          : at.kind === "pdf"
            ? item.media?.mime === "application/pdf"
            : item.media?.mime.startsWith("video/");
      if (!valid) throw new LibraryError("Posição de leitura indisponível.");
      await db
        .prepare(
          insert +
            ",position,progress) VALUES(?,?,?,?,?,?,?)" +
            conflict +
            "position=excluded.position,progress=max(progress,excluded.progress)",
        )
        .bind(...args, JSON.stringify(at), input.progress)
        .run();
    } else {
      if (
        !contentFor(item)?.blocks.some((block) =>
          block.checks?.some((check) => check.id === input.check),
        )
      )
        throw new LibraryError("Item de checklist indisponível.");
      await db
        .prepare(
          insert +
            ",checks) VALUES(?,?,?,?,?,?)" +
            conflict +
            "checks=json_patch(checks,excluded.checks)",
        )
        .bind(...args, JSON.stringify({ [input.check]: input.on }))
        .run();
    }
    return reply({ ok: true });
  } catch (error) {
    return errorReply(error);
  }
}
