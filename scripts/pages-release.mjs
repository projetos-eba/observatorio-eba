import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { setTimeout as wait } from "node:timers/promises";

const project = "observatorio-eba";
const origin = "https://hub.ebaagencia.com";
const branch = "main";
const databaseId = "1d6da975-e3ab-4c41-aa12-2926c49965df";
const bucket = "observatorio-eba-arquivos";
const shaPattern = /^[a-f0-9]{40}$/;
const projectPath = "/pages/projects/" + project;

export function schemaFingerprint() {
  const manifest = execFileSync("git", ["ls-tree", "-r", "HEAD", "--", "drizzle", "db/schema.ts"]);
  if (!manifest.length) throw new Error("Não foi possível ler a versão do esquema no Git.");
  return createHash("sha256").update(manifest).digest("hex");
}

export function assertApprovedSchema(approved, fingerprint) {
  if (!/^[a-f0-9]{64}$/.test(approved ?? "") || approved !== fingerprint) {
    throw new Error("Esquema D1 ainda não confirmado. Siga o runbook de migrações antes do deploy.");
  }
}

export function productionDeployment(data) {
  const config = data.deployment_configs?.production;
  const vars = config?.env_vars ?? {};
  if (data.name !== project || data.source || data.production_branch !== branch ||
      !data.domains?.includes(new URL(origin).hostname) ||
      config?.d1_databases?.DB?.id !== databaseId || config.r2_buckets?.BUCKET?.name !== bucket ||
      config.fail_open !== false || !config.compatibility_flags?.includes("nodejs_compat") ||
      !vars.EBA_ACCESS_ISSUER || !vars.EBA_ACCESS_AUDIENCE) {
    throw new Error("Configuração de produção divergente. O projeto, o domínio e os bindings devem ser conferidos.");
  }
  const active = data.canonical_deployment;
  if (active?.environment !== "production" || active?.latest_stage?.name !== "deploy" ||
      active.latest_stage.status !== "success" || !active.id) {
    throw new Error("O Cloudflare não confirmou um deploy de produção disponível para reversão.");
  }
  return active;
}

export function isAccessProtected(response) {
  if (!response.headers.has("cf-ray")) return false;
  if (response.status === 401 || response.status === 403) return true;
  if (response.status !== 302 && response.status !== 303) return false;
  try {
    const login = new URL(response.headers.get("location"));
    return login.protocol === "https:" && login.hostname.endsWith(".cloudflareaccess.com") &&
      login.pathname.startsWith("/cdn-cgi/access/login");
  } catch {
    return false;
  }
}

const deploymentSha = (deployment) => deployment.deployment_trigger?.metadata?.commit_hash;

async function cloudflare(path, token, account, method = "GET") {
  const response = await fetch("https://api.cloudflare.com/client/v4/accounts/" + account + path, {
    method,
    headers: { Authorization: "Bearer " + token, Accept: "application/json" },
    signal: AbortSignal.timeout(15000),
    redirect: "error",
  });
  const body = await response.json();
  if (!response.ok || !body.success) {
    const codes = body.errors?.map(({ code }) => code).filter(Number.isInteger).join(", ");
    throw new Error("Falha na API do Cloudflare. HTTP " + response.status + (codes ? " · códigos " + codes : ""));
  }
  return body.result;
}

async function smoke(attempts = 1) {
  let observed = false;
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      const results = await Promise.all(["/", "/api/crm"].map(async (path) => {
        const response = await fetch(origin + path, { redirect: "manual", signal: AbortSignal.timeout(10000) });
        await response.body?.cancel();
        return isAccessProtected(response);
      }));
      if (results.every(Boolean)) return "protected";
      observed = true;
    } catch {
      // A network error alone is insufficient evidence for an automatic rollback.
    }
    if (attempt + 1 < attempts) await wait(5000);
  }
  return observed ? "unexpected" : "unreachable";
}

async function publish() {
  const { CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: account,
    HUB_D1_SCHEMA_SHA256: approved, GITHUB_SHA: sha } = process.env;
  if (!token || !/^[a-f0-9]{32}$/.test(account ?? "") || !shaPattern.test(sha ?? "")) {
    throw new Error("Configure as credenciais do ambiente de produção e execute a partir de main pelo GitHub Actions.");
  }
  const git = (args) => execFileSync("git", args, { encoding: "utf8" }).trim();
  if (git(["rev-parse", "HEAD"]) !== sha) throw new Error("Checkout diferente do SHA autorizado.");
  assertApprovedSchema(approved, schemaFingerprint());

  const readProject = () => cloudflare(projectPath, token, account);
  const previous = productionDeployment(await readProject());
  console.log("Deploy de produção anterior: " + previous.id + " · " + deploymentSha(previous));
  if (await smoke(3) !== "protected") {
    throw new Error("A proteção pública do domínio diverge da esperada antes da publicação.");
  }
  if (deploymentSha(previous) === sha) {
    console.log("O SHA já está ativo em produção.");
    return;
  }

  const cli = resolve("node_modules/wrangler/bin/wrangler.js");
  const assets = resolve("dist/pages-upload");
  const scratch = await mkdtemp(resolve(tmpdir(), "hub-pages-deploy-"));
  try {
    const remoteMain = git(["ls-remote", "https://github.com/projetos-eba/observatorio-eba.git", "refs/heads/main"]).split(/\s+/)[0];
    if (remoteMain !== sha) throw new Error("Main avançou. A execução mais recente publicará o novo SHA.");
    const result = spawnSync(process.execPath, [
      cli, "pages", "deploy", assets,
      "--project-name", project, "--branch", branch, "--no-bundle",
      "--commit-hash", sha, "--commit-dirty=false", "--commit-message", "GitHub Actions · " + sha.slice(0, 7),
    ], { cwd: scratch, stdio: "inherit", timeout: 480000 });
    if (result.error || result.status !== 0) {
      throw new Error("O Wrangler não confirmou o deploy. Confira a versão ativa no painel antes de tentar novamente.");
    }
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }

  let release;
  for (let attempt = 0; attempt < 6; attempt++) {
    const data = await readProject();
    // The canonical pointer can update after the upload has returned.
    if (deploymentSha(data.canonical_deployment ?? {}) === sha) {
      release = productionDeployment(data);
      break;
    }
    await wait(5000);
  }
  if (!release) throw new Error("O Cloudflare ainda não confirmou o SHA publicado como canônico. Confira o painel.");
  const check = await smoke(4);
  if (check === "protected") {
    console.log("Produção confirmada: " + release.id + " · " + sha);
    return;
  }
  if (check === "unexpected") {
    const current = productionDeployment(await readProject());
    if (current.id === release.id) {
      await cloudflare(projectPath + "/deployments/" + encodeURIComponent(previous.id) + "/rollback", token, account, "POST");
      const restored = productionDeployment(await readProject());
      if (restored.id === previous.id && await smoke(3) === "protected") {
        throw new Error("A verificação pós-deploy falhou. O deploy anterior foi restaurado.");
      }
      throw new Error("A verificação pós-deploy falhou. Confira a reversão no painel do Cloudflare.");
    }
  }
  throw new Error("Não foi possível validar o domínio após o deploy. Confira o deploy canônico e o Cloudflare Access.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  if (process.argv[2] === "--schema-fingerprint") console.log(schemaFingerprint());
  else {
    try {
      await publish();
    } catch (error) {
      console.error(error.message);
      process.exitCode = 1;
    }
  }
}
