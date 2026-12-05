import assert from "node:assert/strict";
import test from "node:test";
import { assertApprovedSchema, isAccessProtected, productionDeployment, schemaFingerprint } from "./pages-release.mjs";

const active = {
  name: "observatorio-eba",
  production_branch: "main",
  domains: ["hub.ebaagencia.com"],
  canonical_deployment: { id: "previous", environment: "production", latest_stage: { name: "deploy", status: "success" } },
  deployment_configs: { production: {
    d1_databases: { DB: { id: "1d6da975-e3ab-4c41-aa12-2926c49965df" } },
    r2_buckets: { BUCKET: { name: "observatorio-eba-arquivos" } },
    fail_open: false,
    compatibility_flags: ["nodejs_compat"],
    env_vars: { EBA_ACCESS_ISSUER: { type: "secret_text" }, EBA_ACCESS_AUDIENCE: { type: "secret_text" } },
  } },
};

test("requires the reviewed D1 schema and deployment migrations", () => {
  const fingerprint = schemaFingerprint();
  assert.doesNotThrow(() => assertApprovedSchema(fingerprint, fingerprint));
  for (const wrong of [undefined, "a".repeat(64), "invalid"]) {
    assert.throws(() => assertApprovedSchema(wrong, fingerprint), /Esquema D1/);
  }
});

test("requires the original production environment and a successful rollback target", () => {
  assert.equal(productionDeployment(active).id, "previous");
  const variations = [
    (p) => { p.source = { type: "github" }; },
    (p) => { p.domains = ["observatorio-eba.pages.dev"]; },
    (p) => { p.deployment_configs.production.d1_databases.DB.id = "other"; },
    (p) => { p.deployment_configs.production.r2_buckets.BUCKET.name = "other"; },
    (p) => { p.deployment_configs.production.fail_open = true; },
    (p) => { delete p.deployment_configs.production.env_vars.EBA_ACCESS_ISSUER; },
    (p) => { p.canonical_deployment.environment = "preview"; },
    (p) => { p.canonical_deployment.latest_stage.status = "failure"; },
  ];
  for (const change of variations) {
    const data = structuredClone(active);
    change(data);
    assert.throws(() => productionDeployment(data), /produção/);
  }
});

test("accepts only protected responses from the Cloudflare edge", () => {
  const response = (status, location, ray = true) => new Response(null, {
    status,
    headers: { ...(ray && { "cf-ray": "test" }), ...(location && { location }) },
  });
  assert.equal(isAccessProtected(response(403)), true);
  assert.equal(isAccessProtected(response(302, "https://eba.cloudflareaccess.com/cdn-cgi/access/login/hub")), true);
  assert.equal(isAccessProtected(response(403, null, false)), false);
  assert.equal(isAccessProtected(response(200)), false);
  assert.equal(isAccessProtected(response(503)), false);
  assert.equal(isAccessProtected(response(302, "https://elsewhere.example/cdn-cgi/access/login/hub")), false);
});
