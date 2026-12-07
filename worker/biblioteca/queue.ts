import { decrypt } from "../../app/integracoes/vault";
import { jobInput, type JobRow } from "../../app/conteudo/biblioteca/ai-model";
import { material, saveMaterial } from "../../app/conteudo/biblioteca/server";
import type { Material, Segment } from "../../app/conteudo/biblioteca/model";
import {
  editorialAnswer,
  transcribe,
  Refused,
  type Evidence,
  type Frame,
} from "./providers";
export interface Env extends Cloudflare.Env {
  DB: D1Database;
  BUCKET: R2Bucket;
  MEDIA?: DurableObjectNamespace;
}
type Prepared = {
  segments: Segment[];
  frames: { second: number; image: string }[];
  audio?: string;
  title?: string;
};
async function prepare(env: Env, m: Material, options: Record<string, string>) {
  const service = env.MEDIA?.get(env.MEDIA.idFromName(m.id));
  const send = (url: string, init: RequestInit) =>
    service
      ? service.fetch(url, init)
      : fetch(url.replace("http://media/", "http://127.0.0.1:4198/"), init);
  const params = new URLSearchParams(options);
  const url = "http://media/prepare?" + params;
  let response: Response;
  if (m.media) {
    const file = await env.BUCKET.get(m.media.key);
    if (!file) throw Error("Arquivo original indisponível.");
    response = await send(url, {
      method: "POST",
      headers: {
        "content-type": m.media.mime,
        "content-length": String(m.media.size),
      },
      body: file.body,
    });
  } else
    response = await send(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url: m.url }),
    });
  if (!response.ok)
    throw Error(
      "Não foi possível ler o material. Confira o original ou adicione um trecho manual.",
    );
  return response.json() as Promise<Prepared>;
}
export async function processOne(env: Env) {
  const db = env.DB,
    now = () => new Date().toISOString();
  // Only pre-provider preparation is replayable after a lost lease.
  const cutoff = new Date(Date.now() - 20 * 60 * 1000).toISOString();
  await db.batch([
    db
      .prepare(
        "UPDATE creative_jobs SET state='queued' WHERE state='preparing' AND updated<?",
      )
      .bind(cutoff),
    db
      .prepare(
        "UPDATE creative_jobs SET state='review',output=? WHERE state='running' AND updated<?",
      )
      .bind(
        JSON.stringify({
          message: "Confira o consumo no provedor antes de repetir.",
        }),
        cutoff,
      ),
  ]);
  const claim = now();
  const row = await db
    .prepare(
      "UPDATE creative_jobs SET state='preparing',updated=? WHERE id=(SELECT id FROM creative_jobs WHERE state='queued' ORDER BY created LIMIT 1) AND state='queued' RETURNING *",
    )
    .bind(claim)
    .first<JobRow>();
  if (!row) return false;
  const jobId = row.id;
  let billed = false,
    charged = 0,
    lease = claim;
  const finish = async (state: string, output: unknown) =>
    db
      .prepare(
        "UPDATE creative_jobs SET state=?,output=?,charged=?,updated=? WHERE id=? AND updated=? AND state IN ('preparing','running')",
      )
      .bind(state, JSON.stringify(output), charged, now(), row.id, lease)
      .run();
  try {
    const parsed = JSON.parse(row.input);
    if (parsed.operation === "capturar") {
      const ref = parsed.refs[0],
        m = await material(db, row.brand, ref.id, ref.version);
      const p = await prepare(env, m, {
        snapshot: "1",
        firstPage: "1",
        lastPage: "200",
      });
      if (!p.segments.length)
        throw Error("Conteúdo indisponível. Cadastre um trecho manual.");
      const { id, title, version, profile, kind, ...data } = m;
      // Store a searchable excerpt for each page within D1's row limit.
      // A targeted analysis can always extract the selected pages from R2 again.
      const excerptBytes = Math.floor(400000 / p.segments.length);
      const encoder = new TextEncoder(),
        decoder = new TextDecoder();
      const excerpts = p.segments.map((s) => ({
        ...s,
        text: decoder
          .decode(encoder.encode(s.text).subarray(0, excerptBytes))
          .replace(/\uFFFD$/, ""),
      }));
      await saveMaterial(
        db,
        row.brand,
        row.member,
        {
          id,
          title:
            title === new URL(m.url || "https://arquivo.local").hostname &&
            p.title
              ? p.title.slice(0, 240)
              : title,
          kind,
          version,
          profile,
        },
        { ...data, segments: [...data.segments, ...excerpts] },
        version,
        { id: jobId, updated: lease },
      );
      await finish("done", { message: "Texto indexado." });
      return true;
    }
    const input = jobInput.parse(parsed);
    const setting = await db
      .prepare(
        "SELECT secret FROM creative_providers WHERE provider=? AND enabled=1",
      )
      .bind(row.provider)
      .first<{ secret: string }>();
    if (!setting) throw Error("O provedor foi desativado.");
    const token = await decrypt(setting.secret, "biblioteca:" + row.provider);
    if (typeof token !== "string") throw Error("Credencial indisponível.");
    const evidence: Evidence = {},
      frames: Frame[] = [];
    let chars = 0;
    function cite(m: Material, s: Segment) {
      const text = s.text.slice(0, 1000);
      const bytes = new TextEncoder().encode(text).length;
      if (chars + bytes > 34000 || Object.keys(evidence).length >= 110)
        return "";
      chars += bytes;
      const key = "R" + (Object.keys(evidence).length + 1);
      evidence[key] = { id: m.id, version: m.version, ...s, text };
      return key;
    }
    async function begin() {
      if (billed) {
        const active = await db.prepare("SELECT 1 FROM creative_jobs WHERE id=? AND updated=? AND state='running'").bind(jobId, lease).first();
        if (!active) throw Error("Execução interrompida.");
      } else {
        const started = now();
        const changed = await db
          .prepare(
            "UPDATE creative_jobs SET state='running',updated=? WHERE id=? AND state='preparing' AND updated=?",
          )
          .bind(started, jobId, lease)
          .run();
        if (!changed.meta.changes)
          throw Error("Execução interrompida antes do envio.");
        lease = started;
        billed = true;
      }
    }
    const selected = await Promise.all(
      input.refs.map((r) => material(db, row.brand, r.id, r.version)),
    );
    for (const m of selected) {
      cite(m, {
        text: m.title + " · " + (m.note || "Ficha da equipe").slice(0, 850),
      });
      const isVideo = m.media?.mime.startsWith("video/"),
        isPdf = m.media?.mime === "application/pdf";
      if (input.operation === "analisar" && (isVideo || isPdf)) {
        const prepared = await prepare(env, m, {
          start: String(input.start),
          end: String(input.end),
          firstPage: String(input.firstPage),
          lastPage: String(input.lastPage),
        });
        for (const fr of prepared.frames) {
          const id = cite(m, { text: "Quadro observado", second: fr.second });
          if (id) frames.push({ id, image: fr.image });
        }
        let speech: Segment[] = [];
        if (prepared.audio) {
          const key =
            "biblioteca/transcricoes/" +
            encodeURIComponent(row.brand) +
            "/" +
            m.id +
            "/" +
            m.version +
            "-" +
            input.start +
            "-" +
            input.end +
            ".json";
          const cached = await env.BUCKET.get(key);
          if (cached) speech = await cached.json<Segment[]>();
          else if (input.provider === "claude")
            cite(m, {
              text: "A fala deste trecho ainda não tem transcrição. A análise usa os quadros e as anotações disponíveis.",
            });
          else if (input.provider === "openai") {
            await begin();
            const t = await transcribe(prepared.audio, token, input.start);
            speech = t.segments;
            charged += t.charged;
            const purged = () => db.prepare(`SELECT 1 FROM workspace_item_state
              WHERE kind='material' AND scope=? AND target=? AND action='purge'`).bind(row.brand,m.id).first();
            if (!await purged()) {
              await env.BUCKET.put(key, JSON.stringify(speech));
              if (await purged()) await env.BUCKET.delete(key);
            }
          }
        }
        for (const s of [...prepared.segments, ...speech]) cite(m, s);
      }
      for (const s of m.segments
        .filter(
          (s) =>
            input.operation === "combinar" ||
            ((s.second === undefined ||
              (s.second >= input.start && s.second < input.end)) &&
              (s.page === undefined ||
                (s.page >= input.firstPage && s.page <= input.lastPage))),
        )
        .slice(0, input.operation === "combinar" ? 6 : 15))
        cite(m, s);
    }
    if (input.operation === "combinar") {
      for (const ref of parsed.neighbors || []) {
        const m = await material(db, row.brand, ref.id, ref.version);
        cite(m, { text: m.title + " · " + m.note.slice(0, 600) });
      }
      for (const id of parsed.analyses || []) {
        const stored = await db
          .prepare(
            "SELECT output FROM creative_jobs WHERE brand=? AND id=? AND state='done'",
          )
          .bind(row.brand, id)
          .first<{ output: string }>();
        if (!stored) continue;
        const answer = JSON.parse(
          stored.output,
        ) as import("../../app/conteudo/biblioteca/model").Analysis;
        for (const o of answer.observations.slice(0, 5)) {
          const source = answer.evidence[o.citation],
            m =
              source &&
              selected.find(
                (x) => x.id === source.id && x.version === source.version,
              );
          if (m)
            cite(m, {
              ...source,
              text: source.text + " · Observação anterior da IA: " + o.text,
            });
        }
      }
    }
    const directives: string[] = [];
    for (const g of parsed.guides || []) {
      const guide = await db
        .prepare(
          "SELECT json_extract(data,'$.text') text FROM hub_entries WHERE brand=? AND kind='guide' AND id=? AND version=?",
        )
        .bind(row.brand, g.id, g.version)
        .first<{ text: string }>();
      if (guide) directives.push(guide.text.slice(0, 500));
    }
    await begin();
    const result = await editorialAnswer(
      input,
      token,
      evidence,
      frames,
      directives,
    );
    charged += result.charged;
    await finish("done", result.output);
  } catch (e) {
    const uncertain = billed && !(e instanceof Refused);
    await finish(uncertain ? "review" : "failed", {
      message: uncertain
        ? "Envio iniciado. Confira o consumo e as citações antes de repetir."
        : e instanceof Error
          ? e.message.slice(0, 260)
          : "Falha ao preparar a análise.",
    });
  }
  return true;
}
