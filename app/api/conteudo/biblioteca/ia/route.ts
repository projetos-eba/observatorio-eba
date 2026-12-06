import { z } from "zod";
import { readJsonRequest } from "../../../../../lib/http-body";
import { encrypt, decrypt } from "../../../../integracoes/vault";
import { fingerprint, reply } from "../../../../conteudo/server";
import {
  access,
  activeMaterial,
  errorReply,
  LibraryError,
  material,
  requireReviewed,
} from "../../../../conteudo/biblioteca/server";
import {
  jobInput,
  models,
  providers,
  reserveCents,
  spentSql,
} from "../../../../conteudo/biblioteca/ai-model";
import { itemArchived } from "../../../../lixeira/server";

export const dynamic = "force-dynamic";
const config = z.object({
  action: z.literal("configurar"),
  provider: z.enum(providers),
  key: z.string().trim().max(1000),
  monthlyCents: z.number().int().min(0).max(1000000),
  enabled: z.boolean(),
});
const run = z.object({
  action: z.enum(["estimar", "executar"]),
  input: jobInput,
});
export async function GET(req: Request) {
  try {
    const { db, brand, session, query } = await access(req);
    if (query.has("config")) {
      if (!session.admin)
        throw new LibraryError("Acesso administrativo necessário.", 403);
      const rows = await db
        .prepare("SELECT provider,enabled,monthlyCents FROM creative_providers")
        .all();
      const usage = await db
        .prepare(
          "SELECT provider," +
            spentSql +
            " used FROM creative_jobs WHERE month=? GROUP BY provider",
        )
        .bind(new Date().toISOString().slice(0, 7))
        .all();
      const pending = await db
        .prepare(
          "SELECT id,provider,reserved,updated FROM creative_jobs WHERE state='review' ORDER BY updated LIMIT 50",
        )
        .all();
      return reply({
        providers: rows.results,
        usage: usage.results,
        pending: pending.results,
      });
    }
    if (query.has("id")) {
      const row = await db
        .prepare(
          "SELECT id,state,output,reserved,charged,provider,input FROM creative_jobs WHERE brand=? AND id=?",
        )
        .bind(brand, query.get("id"))
        .first();
      if (!row) throw new LibraryError("Análise indisponível.", 404);
      return reply({
        ...row,
        input: undefined,
        refs: JSON.parse(String(row.input)).refs,
        output: row.output ? JSON.parse(String(row.output)) : null,
      });
    }
    const id = query.get("material") || "";
    const rows = await db
      .prepare(
        "SELECT id,state,provider,created,json_extract(input,'$.operation') operation,json_extract(input,'$.refs[0].id') material FROM creative_jobs WHERE provider<>'local' AND brand=? AND (?='' OR EXISTS(SELECT 1 FROM json_each(input,'$.refs') WHERE json_extract(value,'$.id')=?)) ORDER BY created DESC LIMIT 20",
      )
      .bind(brand, id, id)
      .all();
    const enabled = await db
      .prepare(
        "SELECT provider FROM creative_providers WHERE enabled=1 AND monthlyCents>0 ORDER BY provider DESC",
      )
      .all<{ provider: string }>();
    return reply({
      jobs: rows.results,
      providers: enabled.results.map((p) => p.provider),
    });
  } catch (e) {
    return errorReply(e);
  }
}
export async function POST(req: Request) {
  try {
    const { db, brand, session } = await access(req);
    const value = await readJsonRequest(req, 16000);
    const p = z
      .union([
        config,
        run,
        z.object({
          action: z.literal("conciliar"),
          id: z.string().uuid(),
          cents: z.number().int().min(0).max(100000),
        }),
      ])
      .parse(value);
    if (p.action === "conciliar") {
      if (!session.admin)
        throw new LibraryError("Acesso administrativo necessário.", 403);
      const r = await db
        .prepare(
          "UPDATE creative_jobs SET state='closed',charged=?,updated=?,output=? WHERE id=? AND state='review'",
        )
        .bind(
          p.cents,
          new Date().toISOString(),
          JSON.stringify({ message: "Consumo conferido por " + session.id }),
          p.id,
        )
        .run();
      if (!r.meta.changes)
        throw new LibraryError("Execução já conciliada.", 409);
      return reply({ ok: true });
    }
    if (p.action === "configurar") {
      if (!session.admin)
        throw new LibraryError("Acesso administrativo necessário.", 403);
      const old = await db
        .prepare("SELECT secret FROM creative_providers WHERE provider=?")
        .bind(p.provider)
        .first<{ secret: string }>();
      const context = "biblioteca:" + p.provider;
      let secret = old?.secret || "";
      if (p.key || p.enabled) {
        const key = p.key || (secret ? await decrypt(secret, context) : "");
        if (typeof key !== "string" || !key)
          throw new LibraryError("Informe a chave do projeto.");
        const r = await fetch(
          p.provider === "openai"
            ? "https://api.openai.com/v1/models/" + models.openai
            : "https://api.anthropic.com/v1/models/" + models.claude,
          {
            headers:
              p.provider === "openai"
                ? { Authorization: "Bearer " + key }
                : { "x-api-key": key, "anthropic-version": "2023-06-01" },
            signal: AbortSignal.timeout(12000),
          },
        );
        if (!r.ok)
          throw new LibraryError(
            "O provedor recusou o teste de acesso ao modelo.",
            422,
          );
        if (p.key) secret = await encrypt(p.key, context);
      }
      if (p.enabled && !p.monthlyCents)
        throw new LibraryError("Defina o teto mensal antes de ativar.");
      await db
        .prepare(
          "INSERT INTO creative_providers(provider,secret,monthlyCents,enabled,updatedBy,updated) VALUES(?,?,?,?,?,?) ON CONFLICT(provider) DO UPDATE SET secret=excluded.secret,monthlyCents=excluded.monthlyCents,enabled=excluded.enabled,updatedBy=excluded.updatedBy,updated=excluded.updated",
        )
        .bind(
          p.provider,
          secret,
          p.monthlyCents,
          Number(p.enabled),
          session.id,
          new Date().toISOString(),
        )
        .run();
      return reply({ ok: true });
    }
    const input = p.input;
    const items = await Promise.all(
      input.refs.map((ref) => activeMaterial(db, brand, ref.id, ref.version)),
    );
    items.forEach(requireReviewed);
    const ctx = await db
      .prepare(
        "SELECT id,version FROM hub_entries h WHERE brand=? AND kind='guide' AND json_extract(data,'$.approved')=1 AND NOT EXISTS(SELECT 1 FROM hub_entries n WHERE n.brand=h.brand AND n.kind=h.kind AND n.id=h.id AND n.version>h.version AND json_extract(n.data,'$.approved')=1) AND (json_extract(data,'$.review')='' OR json_extract(data,'$.review')>=date('now')) ORDER BY version DESC LIMIT 5",
      )
      .bind(brand)
      .all();
    const neighborIds =
      input.operation === "combinar"
        ? [...new Set(items.flatMap((m) => m.related))]
            .filter((id) => !items.some((m) => m.id === id))
            .slice(0, 8)
        : [];
    const neighbors = (await Promise.all(neighborIds.map(async (id) =>
      await itemArchived(db, { kind: "material", scope: brand, target: id }) ? null : material(db, brand, id))))
      .flatMap((m) => m && m.knowledge?.status !== "pending_review" ? [{ id: m.id, version: m.version }] : []);
    const analyses =
      input.operation === "combinar"
        ? (
            await Promise.all(
              input.refs.map((r) =>
                db
                  .prepare(
                    "SELECT id FROM creative_jobs WHERE brand=? AND state='done' AND json_extract(input,'$.operation')='analisar' AND json_extract(input,'$.refs[0].id')=? AND json_extract(input,'$.refs[0].version')=? ORDER BY updated DESC LIMIT 1",
                  )
                  .bind(brand, r.id, r.version)
                  .first<{ id: string }>(),
              ),
            )
          ).flatMap((x) => (x ? [x.id] : []))
        : [];
    const inputData = JSON.stringify({
      ...input,
      neighbors,
      analyses,
      guides: ctx.results,
      model: models[input.provider],
      promptVersion: 1,
    });
    const key = await fingerprint(inputData);
    const existing = await db
      .prepare(
        "SELECT id,state FROM creative_jobs WHERE brand=? AND fingerprint=?",
      )
      .bind(brand, key)
      .first<{ id: string; state: string }>();
    const reserved = reserveCents(
      input,
      items.some((i) => i.media?.mime.startsWith("video/")),
    );
    const settings = await db
      .prepare(
        "SELECT enabled,monthlyCents FROM creative_providers WHERE provider=?",
      )
      .bind(input.provider)
      .first<{ enabled: number; monthlyCents: number }>();
    if (p.action === "estimar")
      return reply({
        reserved,
        enabled: !!settings?.enabled,
        cached: existing?.state === "done",
        model: models[input.provider],
      });
    if (existing && !["failed", "closed"].includes(existing.state))
      return reply(existing);
    if (!settings?.enabled)
      throw new LibraryError("Ative o provedor em Integrações.", 409);
    const id = crypto.randomUUID(),
      now = new Date().toISOString(),
      month = now.slice(0, 7);
    const sql =
      "INSERT INTO creative_jobs(id,brand,fingerprint,provider,month,member,reserved,state,input,created,updated) SELECT ?,?,?,?,?,?,?,'queued',?,?,? WHERE ?+(SELECT " +
      spentSql +
      " FROM creative_jobs WHERE provider=? AND month=?)<=(SELECT monthlyCents FROM creative_providers WHERE provider=? AND enabled=1) ON CONFLICT(brand,fingerprint) DO NOTHING";
    const stmts = [];
    if (existing)
      stmts.push(
        db
          .prepare(
            "UPDATE creative_jobs SET fingerprint=id WHERE id=? AND fingerprint=? AND state IN ('closed','failed')",
          )
          .bind(existing.id, key),
      );
    stmts.push(
      db
        .prepare(sql)
        .bind(
          id,
          brand,
          key,
          input.provider,
          month,
          session.id,
          reserved,
          inputData,
          now,
          now,
          reserved,
          input.provider,
          month,
          input.provider,
        ),
    );
    await db.batch(stmts);
    const accepted = await db
      .prepare(
        "SELECT id,state FROM creative_jobs WHERE brand=? AND fingerprint=?",
      )
      .bind(brand, key)
      .first();
    if (!accepted)
      throw new LibraryError(
        "O saldo disponível do teto mensal é insuficiente.",
        409,
      );
    return reply(accepted, 202);
  } catch (e) {
    return errorReply(e);
  }
}
