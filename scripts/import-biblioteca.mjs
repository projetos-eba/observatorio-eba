import {
  readFile,
  readdir,
  stat,
  mkdtemp,
  writeFile,
  rm,
} from "node:fs/promises";
import { createReadStream } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { basename, join, resolve } from "node:path";
import { homedir, tmpdir } from "node:os";
import { materialSearchText } from "../app/conteudo/biblioteca/search-text.mjs";
import { pathToFileURL } from "node:url";

const args = process.argv.slice(2);
const option = (key, fallback) =>
  args.includes(key) ? args[args.indexOf(key) + 1] : fallback;
const remote = args.includes("--apply-remote");
const apply = remote || args.includes("--apply-local");
if (
  remote &&
  (!option("--config", "") ||
    !option("--bucket", "") ||
    args.includes("--apply-local"))
)
  throw Error(
    "Para a importação remota, informe --config e --bucket explicitamente.",
  );
const workspace = resolve(
  option("--source", join(homedir(), "edicao_de_video")),
);
const root = join(workspace, "biblioteca-conteudo-eba");
const { parseLibrary, sections } = await import(
  pathToFileURL(join(workspace, "app-biblioteca/content.js"))
);
const names = {
  estrategia: "README",
  ganchos: "ganchos",
  dores: "dores-e-temas",
  roteiros: "roteiros-e-ideias",
  experimentos: "experimentos",
  fontes: "fontes-e-cruzamentos",
  estudos: "estudos-e-temas",
  "estudo-f13": "estudo-instagram-f13",
  grade: "grade-30-dias",
};
const docs = Object.fromEntries(
  await Promise.all(
    Object.entries(names).map(async ([id, name]) => [
      id,
      { markdown: await readFile(join(root, name + ".md"), "utf8") },
    ]),
  ),
);
const lib = parseLibrary(docs);
const catalog = JSON.parse(
  await readFile(join(root, "formatos-criativos.json"), "utf8"),
);
const rows = new Map(),
  files = new Map();
const hash = (s) => createHash("sha256").update(s).digest("hex");
function add(id, kind, title, note, extra = {}, profile = "") {
  const data = {
    note,
    url: "",
    byline: "",
    related: [],
    segments: [],
    ...extra,
  };
  rows.set(id, { id, kind, title, profile, data });
}
function codes(s) {
  return [...new Set(s.match(/\b[GDEF]\d{2,}\b/g) || [])];
}
function cleaned(s) {
  let out = s.replace(
    /<[^>]*\/Downloads\/[^>]*>|\/Users\/[^)\n]*\/Downloads\/[^)\n]*/g,
    "arquivo de origem",
  );
  for (const [id, name] of Object.entries(names))
    out = out.replaceAll("](" + name + ".md", "](material:DOC-" + id);
  return out
    .replace(/\]\(referencias\/(F\d+)\.(?:pdf|mp4|jpg)/g, "](material:$1")
    .replaceAll("](../storyboard-eba-30s.png", "](material:STORYBOARD")
    .replaceAll("](../EBA-Escalando-o-Desperdicio.mp4", "](material:VIDEO-EBA");
}
async function media(path) {
  const digest = createHash("sha256");
  for await (const chunk of createReadStream(path)) digest.update(chunk);
  const key = "biblioteca/eba/import/" + digest.digest("hex");
  files.set(key, path);
  const name = basename(path),
    ext = name.split(".").pop().toLowerCase();
  return {
    key,
    name,
    size: (await stat(path)).size,
    mime: {
      pdf: "application/pdf",
      mp4: "video/mp4",
      jpg: "image/jpeg",
      png: "image/png",
    }[ext],
  };
}
for (const x of lib.hooks)
  add(x.id, "Gancho", x.title, x.example, {
    segments: [
      { text: x.reaction },
      { text: x.use },
      { text: x.delivery },
    ].filter((x) => x.text),
  });
for (const x of lib.pains)
  add(x.id, "Dor", x.title, x.text, { related: codes(x.text) });
for (const x of lib.experiments)
  add(x.id, "Experimento", x.title, x.text, { related: codes(x.text) });
const refs = await readdir(join(root, "referencias"));
for (const x of lib.sources) {
  const file = refs.find(
    (n) => n.startsWith(x.id + ".") && !n.endsWith(".jpg"),
  );
  const downloads = {
    F01: "Grade_de_Programacao_STINT.pdf",
    F02: "Transforme uma reunião simples em conteúdos virais.pdf",
  };
  const path = file
    ? join(root, "referencias", file)
    : downloads[x.id]
      ? join(homedir(), "Downloads", downloads[x.id].normalize("NFD"))
      : null;
  const object = path ? await media(path) : null;
  const cover = refs.find((n) => n === x.id + ".jpg");
  const chapter =
    catalog.formats.find((f) => f.reference === x.id)?.chapters || [];
  const study = x.id === "F13" ? docs["estudo-f13"].markdown : "";
  const segments = chapter.map((c) => ({ second: c.time, text: c.label }));
  for (const section of sections(study))
    for (const m of section.text.matchAll(
      /\[(\d+:\d+)\]\(referencias\/F13\.mp4#t=(\d+)\)/g,
    ))
      segments.push({ second: +m[2], text: section.title });
  const src = sections(docs.fontes.markdown).find((s) =>
    s.title.startsWith(x.id + " "),
  );
  const url = src?.text.match(/\]\((https:\/\/[^)\s]+)\)/)?.[1] || "";
  add(
    x.id,
    object?.mime === "video/mp4"
      ? "Vídeo"
      : object?.mime === "application/pdf"
        ? "PDF"
        : "Estudo",
    x.title,
    cleaned(x.text),
    {
      url,
      media: object || undefined,
      cover: cover ? await media(join(root, "referencias", cover)) : undefined,
      segments,
      related: codes(x.text).filter((c) => c !== x.id),
    },
  );
}
for (const f of catalog.formats)
  add(f.id, "Formato", f.title, f.summary, {
    related: [f.reference],
    segments: [
      { text: f.variable },
      ...f.beats.map((b) => ({ text: b.title + " · " + b.cue })),
    ],
  });
for (const x of lib.days)
  add(
    "DIA-" + String(x.day).padStart(2, "0"),
    "Pauta",
    x.series + " · Dia " + x.day,
    x.topic,
    {
      segments: [
        { text: x.hook },
        { text: x.action },
        { text: [x.formatDetail, x.function, x.intent].join(" · ") },
      ],
      related: x.references,
    },
    x.profile,
  );
for (const f of await readdir(join(root, "rascunhos"))) {
  if (!f.endsWith(".json")) continue;
  const d = JSON.parse(await readFile(join(root, "rascunhos", f), "utf8"));
  const day = "DIA-" + String(d.day).padStart(2, "0");
  const id = "ROT-" + d.experimentId;
  add(
    id,
    "Roteiro",
    d.fields.title,
    d.fields.delivery,
    {
      script: { fields: d.fields, scenes: d.scenes, experiment: d.experiment },
      related: [day, d.format, ...d.references],
    },
    d.profile,
  );
  rows.get(day).data.related.push(id, d.format);
}
for (const [id, doc] of Object.entries(docs)) {
  const parts = sections(doc.markdown);
  add("DOC-" + id, "Estudo", parts[0].title, "", {
    segments: parts.map((s) => ({
      anchor: s.slug,
      text: cleaned(s.title + "\n" + s.text),
    })),
    related: codes(doc.markdown),
  });
}
for (const [i, s] of sections(docs.estudos.markdown)
  .filter(
    (x) =>
      x.level === 2 &&
      !["Temas do acervo", "Estudo em destaque"].includes(x.title),
  )
  .entries())
  add("TEMA-" + (i + 1), "Tema", s.title, cleaned(s.text), {
    related: codes(s.text),
  });
for (const [id, file] of [
  ["STORYBOARD", "storyboard-eba-30s.png"],
  ["VIDEO-EBA", "EBA-Escalando-o-Desperdicio.mp4"],
])
  add(
    id,
    id === "VIDEO-EBA" ? "Vídeo" : "Estudo",
    file,
    "Referência do projeto EBA.",
    { media: await media(join(workspace, file)) },
  );
for (const row of rows.values())
  row.data.related = [...new Set(row.data.related)].filter(
    (x) => x !== row.id && rows.has(x),
  );
const stats = {};
for (const r of rows.values()) stats[r.kind] = (stats[r.kind] || 0) + 1;
console.log(
  JSON.stringify(
    {
      materiais: rows.size,
      arquivos: files.size,
      tipos: stats,
      simulacao: !apply,
    },
    null,
    2,
  ),
);
if (apply) {
  const scratch = await mkdtemp(join(tmpdir(), "eba-acervo-"));
  const wr = (...args) =>
    execFileSync(
      process.execPath,
      [
        "--import",
        "./scripts/sites-env.mjs",
        "node_modules/wrangler/bin/wrangler.js",
        ...args,
      ],
      { encoding: "utf8", maxBuffer: 32e6 },
    );
  const flags = remote
    ? ["--remote", "--config", resolve(option("--config", ""))]
    : [
        "--local",
        "--persist-to",
        resolve(option("--state", ".wrangler/state")),
        "--config",
        "dist/server/wrangler.json",
      ];
  const bucket = option("--bucket", "site-creator-r2");
  const table = "creative_import_" + randomUUID().replaceAll("-", "");
  const sql = (s) => "'" + String(s).replaceAll("'", "''") + "'";
  const query = (s) =>
    JSON.parse(wr("d1", "execute", "DB", ...flags, "--command", s, "--json"))[0]
      .results;
  try {
    if (
      !remote &&
      !query("SELECT name FROM sqlite_master WHERE name='creative_materials'")
        .length
    )
      wr(
        "d1",
        "execute",
        "DB",
        ...flags,
        "--file",
        "drizzle/0015_biblioteca_criativa.sql",
      );
    const existing = new Map(
      query(
        "SELECT id,json_extract(data,'$.sourceHash') AS hash,CASE WHEN kind='Roteiro' THEN search END AS scriptSearch FROM creative_materials WHERE brand='eba' AND version=1",
      ).map((r) => [r.id, r]),
    );
    const pending = [];
    let newMaterials = false;
    for (const row of rows.values()) {
      const digest = hash(JSON.stringify(row));
      const search = materialSearchText(row, row.data);
      const previous = existing.get(row.id);
      if (previous) {
        if (previous.hash !== digest)
          throw Error("Origem mudou desde a importação. Revise " + row.id);
        if (!row.data.script || previous.scriptSearch === search) continue;
      } else {
        newMaterials = true;
      }
      row.data.sourceHash = digest;
      // D1 limits individual SQL statements. Build large values in staging pieces.
      const values = previous
        ? { search }
        : { search, data: JSON.stringify(row.data) };
      const chunks = [];
      for (const [field, value] of Object.entries(values))
        for (let i = 0; i < value.length; i += 8000)
          chunks.push(
            "INSERT INTO creative_import_chunks VALUES(" +
              [row.id, field, i, value.slice(i, i + 8000)].map(sql).join(",") +
              ");",
          );
      const from = (field) =>
        "(SELECT group_concat(part,'') FROM (SELECT part FROM creative_import_chunks WHERE id=" +
        sql(row.id) +
        " AND field=" +
        sql(field) +
        " ORDER BY pos))";
      pending.push(...chunks);
      if (previous) {
        pending.push(
          "UPDATE creative_materials SET search=" +
            from("search") +
            " WHERE brand='eba' AND version=1 AND id=" +
            sql(row.id) +
            " AND json_extract(data,'$.sourceHash')=" +
            sql(digest) +
            ";",
        );
        continue;
      }
      pending.push(
        "INSERT OR IGNORE INTO creative_materials(brand,id,version,title,kind,profile,search,data,author,created) VALUES('eba'," +
          sql(row.id) +
          ",1," +
          [row.title, row.kind, row.profile].map(sql).join(",") +
          "," +
          from("search") +
          "," +
          from("data") +
          ",'importacao',CURRENT_TIMESTAMP);",
      );
    }
    if (newMaterials || args.includes("--verify-media")) {
      for (const [key, path] of files) {
        if (newMaterials)
          wr(
            "r2",
            "object",
            "put",
            bucket + "/" + key,
            ...flags,
            "--file",
            path,
          );
        const copy = join(scratch, "verify.bin");
        wr("r2", "object", "get", bucket + "/" + key, ...flags, "--file", copy);
        const digest = createHash("sha256");
        for await (const chunk of createReadStream(copy)) digest.update(chunk);
        if (key.split("/").pop() !== digest.digest("hex"))
          throw Error("Integridade divergente: " + basename(path));
      }
      console.log(files.size, "arquivos conferidos por SHA-256 no R2.");
    }
    if (pending.length) {
      const file = join(scratch, "catalog.sql");
      await writeFile(
        file,
        [
          "CREATE TABLE IF NOT EXISTS creative_import_chunks(id TEXT,field TEXT,pos INTEGER,part TEXT);",
          "DELETE FROM creative_import_chunks;",
          ...pending,
          "DROP TABLE creative_import_chunks;",
        ]
          .join("\n")
          .replaceAll("creative_import_chunks", table),
      );
      wr("d1", "execute", "DB", ...flags, "--file", file);
    }
    console.log(
      "Verificados",
      query(
        "SELECT count(*) AS total FROM creative_materials WHERE brand='eba' AND version=1",
      )[0].total,
      remote ? "materiais no D1 remoto." : "materiais no D1 local.",
    );
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}
