import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import {readdirSync,readFileSync} from "node:fs";
import {realpathSync} from "node:fs";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
import {Miniflare} from "miniflare";

export async function checkIntegrations(inspect=async()=>{}){
 const day=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
 const ig="17841400004250000",ad="900045",waba="800456",number="700444",token="Token_Fixture_12345",secret=randomBytes(32).toString("hex");
 let mode="healthy",held,release;
 let mediaCalls=0;
 const feedCalls = [];
 let clarityAvailable = false;
 let googleGate;
 function pauseGoogleCollection() {
   const started = Promise.withResolvers();
   const released = Promise.withResolvers();
   googleGate = { started, released };
   return { started: started.promise, release: released.resolve };
 }
 let consentCount = 0, wrongEmail = false, expireGa4 = false, revokedProperty = "", lastSecret = "";
 const officialEmail = "dados@eba.example";
 const oauthClient = "1234-hub.apps.googleusercontent.com";
 const mf=new Miniflare({
  host:"127.0.0.1",port:0,modulesRoot:realpathSync("dist/server"),
  modules:["index.js",...readdirSync("dist/server",{recursive:true}).filter(f=>f.endsWith(".js")&&f!=="index.js")].map(file=>({type:"ESModule",path:join(realpathSync("dist/server"),file)})),
  compatibilityDate:"2026-01-01",compatibilityFlags:["nodejs_compat"],
  bindings:{EBA_TRASH_ENABLED:"1",EBA_INTEGRATION_KEY:randomBytes(32).toString("hex"),EBA_INTEGRATION_SCHEDULER:secret,EBA_GOOGLE_CLIENT_ID:"oauth-test",EBA_GOOGLE_CLIENT_SECRET:"secret-test",EBA_GOOGLE_ADS_DEVELOPER_TOKEN:"developer-test"},
  d1Databases:{DB:"integration-test"},r2Buckets:{BUCKET:"integration-test"},
  assets:{directory:realpathSync("dist/client"),binding:"ASSETS",routerConfig:{has_user_worker:true,invoke_user_worker_ahead_of_assets:true}},
  outboundService:async req=>{
   const address = new URL(req.url);
   if (address.hostname === "oauth2.googleapis.com") {
    assert.equal(req.method, "POST");
    const form = new URLSearchParams(await req.text());
    if (form.get("grant_type") === "authorization_code") {
      assert.match(form.get("code_verifier"), /^[a-f0-9]{64}$/);
      const shared = form.get("client_id") === oauthClient;
      if (shared) consentCount++;
      const scope = { ads: "adwords", ga4: "analytics.readonly", search: "webmasters.readonly" }[form.get("code")];
      assert(scope);
      return Response.json({ refresh_token: shared ? "agency-refresh-" + form.get("code") : "oauth-verified-token",
        scope: "https://www.googleapis.com/auth/" + scope, access_token: "google-identity-access" });
    }
    assert.equal(form.get("grant_type"), "refresh_token");
    if (form.get("refresh_token")?.startsWith("agency-refresh-")) {
      assert.equal(form.get("client_id"), oauthClient);
      lastSecret = form.get("client_secret");
      if (expireGa4 && form.get("refresh_token") === "agency-refresh-ga4")
        return Response.json({ error: "invalid_grant", error_description: "sensitive-identity" }, { status: 400 });
      return Response.json({ access_token: "google-agency-access" });
    }
    return Response.json({ access_token: "google-test-access" });
   }
   if (address.hostname === "openidconnect.googleapis.com") {
    assert.equal(req.headers.get("Authorization"), "Bearer google-identity-access");
    return Response.json({ email: wrongEmail ? "outra@example.test" : officialEmail, email_verified: true });
   }
   const shared = req.headers.get("Authorization") === "Bearer google-agency-access";
   if (address.pathname === "/webmasters/v3/sites") return Response.json({ siteEntry: shared
    ? [{ siteUrl: "sc-domain:patrimonio.test", permissionLevel: "siteRestrictedUser" }]
    : [{ siteUrl: "sc-domain:pilot.test", permissionLevel: "siteOwner" }] });
   if (address.hostname === "analyticsadmin.googleapis.com") return Response.json({
    accountSummaries: [{ propertySummaries: shared ? [
      { property: "properties/64321", displayName: "GA4 Horizonte" },
      { property: "properties/75321", displayName: "GA4 Estúdio" },
    ].filter(property => property.property !== revokedProperty) : [{ property: "properties/54321", displayName: "GA4 Piloto" }] }],
   });
   if (address.pathname === "/v26/customers:listAccessibleCustomers") {
    if (shared) assert.equal(req.headers.get("developer-token"), null);
    return Response.json({ resourceNames: [shared ? "customers/9999999999" : "customers/9876543210"] });
   }
   if (address.hostname === "googleads.googleapis.com") {
    const content = await req.clone().text();
    if (shared && !content.includes("segments.date")) {
      const customer = address.pathname.split("/")[3];
      if (content.includes("customer_client")) {
        assert.equal(req.headers.get("login-customer-id"), "9999999999");
        return Response.json({ results: [{ customerClient: { id: "8987654321", descriptiveName:"Ads do cliente", currencyCode:"BRL" } }] });
      }
      if (customer === "8987654321") assert.equal(req.headers.get("login-customer-id"), "9999999999");
      return Response.json({ results: [{ customer: { id: customer, descriptiveName: "Ads do cliente", currencyCode: "BRL", manager: customer === "9999999999" } }] });
    }
    if (address.pathname.includes("9876543210") && !content.includes("segments.date"))
      return Response.json({ results: [{ customer: { id: "9876543210", descriptiveName: "Ads Piloto", currencyCode: "USD", manager: false } }] });
   }
   if (["googleads.googleapis.com", "analyticsdata.googleapis.com", "www.googleapis.com"].includes(address.hostname)) {
    assert.equal(req.method, "POST");
    assert.equal(req.headers.get("Authorization"), shared ? "Bearer google-agency-access" : "Bearer google-test-access");
    const body = await req.json();
    if (googleGate) {
      const gate = googleGate;
      googleGate = undefined;
      gate.started.resolve();
      await gate.released.promise;
    }
    const at = body.dateRanges?.[0].endDate || body.endDate || [...body.query.matchAll(/'([0-9-]+)'/g)].at(-1)[1];
    if (address.hostname === "googleads.googleapis.com") {
     assert.equal(req.headers.get("developer-token"), shared ? null : "developer-test");
     return Response.json({ results: [{ campaign: { id: "42", name: "Campanha Google" }, customer: { currencyCode: address.pathname.includes("9876543210") ? "USD" : "BRL" },
      segments: { date: at }, metrics: { costMicros: "17200000", impressions: "120", clicks: "21", conversions: 2 } }] });
    }
    if (address.hostname === "analyticsdata.googleapis.com" && revokedProperty && address.pathname.includes(revokedProperty))
      return Response.json({ error: { message: "sensitive-identity" } }, { status: 403 });
    if (address.hostname === "analyticsdata.googleapis.com") return Response.json({ rows: [{ dimensionValues: [{ value: at.replaceAll("-", "") }],
     metricValues: [{ value: "31" }, { value: "4" }] }] });
    return Response.json({ rows: [{ keys: [at], clicks: 6, impressions: 55 }] });
   }
   if (["blog.google", "about.ads.microsoft.com", "clarity.microsoft.com"].includes(address.hostname)) {
    feedCalls.push(address.hostname);
    if (address.hostname === "clarity.microsoft.com" && !clarityAvailable) return new Response("unavailable", { status: 503 });
    return new Response(`<rss><channel><item><title>Search campaign tracking policy update</title><link>${address.origin}/article?utm_source=rss</link>
     <pubDate>${new Date().toUTCString()}</pubDate><description>Campaign measurement update.</description></item></channel></rss>`);
   }
   assert.equal(req.method,"GET");assert.equal(req.headers.get("Authorization"),"Bearer "+token);
   const url=new URL(req.url),path=url.pathname.replace(/^\/v27\.0\//,""),after=url.searchParams.get("after");
   assert(["graph.instagram.com","graph.facebook.com"].includes(url.hostname));
   const media=[{id:"180045001",timestamp:day+"T15:00:00Z",caption:"Conteúdo de teste",media_type:"IMAGE",permalink:"https://www.instagram.com/p/teste/",like_count:12,comments_count:3},{id:"180045002",timestamp:day+"T16:00:00Z",caption:"Segunda publicação",media_type:"VIDEO"}];
   const adMeta={id:"act_"+ad,name:"Conta de demonstração",currency:"BRL",timezone_name:"America/Sao_Paulo"};
   if(path==="me")return Response.json(mode==="expired"?{error:{code:190,message:"token "+token}}:{user_id:ig,username:"eba_piloto"});
   if(path===ig+"/media"){
    if(url.searchParams.get("fields")==="id")return Response.json({data:[]});
    mediaCalls++;
    if(mode==="hold"&&!after){held?.();await new Promise(r=>{release=r})}
    if(mode==="limit")return Response.json({error:{code:4}},{status:429,headers:{"Retry-After":"1200"}});
    if(after&&mode==="partial")return Response.json({error:{is_transient:true,message:token}},{status:502});
    return Response.json(after?{data:[media[1]]}:{data:[media[0]],paging:{next:"https://graph.instagram.com/unused?access_token="+token,cursors:{after:"page2"}}});
   }
   if(path==="me/adaccounts")return Response.json({data:[adMeta]});
   if(path==="act_"+ad)return Response.json(adMeta);
   if(path==="act_"+ad+"/insights"){
    if(!url.searchParams.has("time_range"))return Response.json({data:[]});
    const {until}=JSON.parse(url.searchParams.get("time_range"));
    return Response.json({data:[{campaign_id:"701",campaign_name:"Campanha QA",date_start:until,spend:"18.90",impressions:"79",clicks:"5"}]});
   }
   if(path===waba+"/phone_numbers")return Response.json({data:[{id:number,display_phone_number:"+55 11 99999-9999",verified_name:"EBA QA"}]});
   return Response.json({error:{code:100}},{status:400});
  },
 });
 const actor={"oai-authenticated-user-id":"integracao-piloto","oai-authenticated-user-email":"integracao@example.test"};
 const origin="http://127.0.0.1";
 const root="/api/integracoes";
 const get=(query="")=>mf.dispatchFetch(origin+root+query,{headers:actor});
 const post=(data,path=root)=>mf.dispatchFetch(origin+path,{method:"POST",headers:{...actor,Origin:origin,"Content-Type":"application/json"},body:JSON.stringify(data)});
 async function verify(response,status=200){
  assert.equal(response.status,status,await response.clone().text());
  const body=await response.json();assert(!JSON.stringify(body).includes(token));return body;
 }
 const state=async(query="")=>verify(await get(query));
 const scheduled=()=>mf.dispatchFetch(origin+root+"/sync",{method:"POST",headers:{Authorization:"Bearer "+secret}});
 try{
  const db=await mf.getD1Database("DB");
  for(const name of readdirSync("drizzle").filter(n=>n.endsWith(".sql")).sort())
   for(const sql of readFileSync("drizzle/"+name,"utf8").split("--> statement-breakpoint"))
    if(sql.trim())await db.prepare(sql.trim()).run();
  await db.batch([
    db.prepare("INSERT INTO crm_members(id,name) VALUES ('integracao-piloto','Operador'),('editor-piloto','Editor')"),
    db.prepare("INSERT INTO workspace_permissions(member,scope,target,grantedBy,grantedAt) VALUES ('integracao-piloto','admin','','integracao-piloto',CURRENT_TIMESTAMP),('editor-piloto','brand','eba','integracao-piloto',CURRENT_TIMESTAMP)"),
  ]);
  const editor = { "oai-authenticated-user-id": "editor-piloto", "oai-authenticated-user-email": "editor@example.test" };
  const editorPost = (body) => mf.dispatchFetch(origin+root,{method:"POST",headers:{...editor,Origin:origin,"Content-Type":"application/json"},body:JSON.stringify(body)});
  assert.equal((await editorPost({action:"test", provider:"instagram",token,secret:"",parent:""})).status,403);
  assert.equal((await editorPost({action:"disconnect",provider:"instagram"})).status,403);
  assert.equal((await mf.dispatchFetch(origin+root,{headers:editor})).status,200);
  assert.equal((await mf.dispatchFetch(origin+root)).status,401);
  assert.equal((await mf.dispatchFetch(origin+root+"/sync",{method:"POST"})).status,403);
  for(const [provider,parent,id] of [["instagram","",ig],["meta_ads","",ad],["whatsapp",waba,number]]){
   const common={provider,parent,token,secret:""};
   assert.equal((await verify(await post({action:"test",...common}))).items[0].id,id);
   await verify(await post({action:"connect",...common,id}));
  }
  const row=await db.prepare("SELECT credential FROM integration_connections WHERE provider='instagram'").first();
  assert(!row.credential.includes(token));
  await verify(await scheduled());
  assert.equal((await state()).posts.length,2);
  assert.equal((await state("?app=meta_ads")).campaigns[0].spend,18.9);
  assert.equal((await state("?app=whatsapp")).selected.phone,"5511999999999");
  const readWorkspace = (route, headers = actor) => mf.dispatchFetch(origin + route, { headers }).then((r) => verify(r));
  const news = await readWorkspace("/api/sources?relevantes=1");
  assert.equal(news.history[0].trigger, "scheduled");
  assert.equal(news.groups.length, 1, JSON.stringify(news));
  assert.equal(news.groups[0].items.length, 2);
  assert(news.history[0].sources.some((source) => !source.ok));
  assert(news.groups[0].items.every((item) => !item.url.includes("utm_source")));
  assert.match((await verify(await post({}, "/api/sources"))).message, /já foi registrada/);
  await verify(await post({ action: "inesperada" }, "/api/sources"), 400);
  await verify(await post({ id: "x".repeat(10_000) }, "/api/sources"), 413);
  await verify(await mf.dispatchFetch(origin + "/api/sources", { method: "POST",
    headers: { ...actor, Origin: origin, "Content-Type": "text/plain" }, body: "{}" }), 415);
  const article = news.groups[0].items[0].id;
  const analysis = await verify(await post({ id: article }, "/api/sources"));
  const duplicate = await verify(await post({ id: news.groups[0].items[1].id }, "/api/sources"));
  assert.equal(analysis.href, duplicate.href);

  const company = crypto.randomUUID();
  await db.batch([db.prepare("INSERT INTO crm_companies(id,name) VALUES(?,?)").bind(company, "Conta QA"),
    db.prepare("INSERT INTO crm_accounts(company,since) VALUES(?,?)").bind(company, new Date(Date.now() - 14 * 86400000).toISOString())]);
  const secondCompany = crypto.randomUUID();
  await db.batch([db.prepare("INSERT INTO crm_companies(id,name) VALUES(?,?)").bind(secondCompany,"Conta Piloto II"),
    db.prepare("INSERT INTO crm_accounts(company,since) VALUES(?,?)").bind(secondCompany, new Date().toISOString())]);
  const google = { clientId: "oauth-test", clientSecret: "secret-test", refreshToken: "reusable-test", developerToken: "developer-test" };
  for (const [provider, resource, currency] of [["google_ads", "1234567890", "BRL"], ["ga4", "98765"], ["search_console", "sc-domain:example.test"], ["meta_ads", ad]]) {
   const result = await verify(await post({ action: "source", provider, resource, company, name: provider, currency,
    auth: provider === "meta_ads" ? undefined : google }, "/api/performance"));
   assert(result.ok);
  }
  const performance = await readWorkspace("/api/performance");
  assert(performance.rows.some((item) => item.values.spend === 17.2 && item.provider === "google_ads"));
  assert(performance.rows.some((item) => item.values.spend === 18.9 && item.provider === "meta_ads"));
  assert(performance.rows.some((item) => item.values.sessions === 31 && item.provider === "ga4"));
  assert(performance.rows.some((item) => item.values.organicClicks === 6 && item.provider === "search_console"));
  assert(!JSON.stringify(performance).includes(google.refreshToken));
  assert.deepEqual((await readWorkspace("/api/performance", editor)).sources, []);
  const ads = performance.sources.find((item) => item.provider === "google_ads");
  const testDay = performance.rows.find((item) => item.source === ads.id).last;
  await db.batch(Array.from({ length: 35 }, (_, index) => {
    const campaign = String(200 + index);
    return db.prepare("INSERT INTO performance_daily(source,day,campaign,data) VALUES(?,?,?,?)")
      .bind(ads.id, testDay, campaign, JSON.stringify({ name: "Campanha " + campaign, values: { spend: 1 } }));
  }));
  const compact = await readWorkspace("/api/performance");
  assert.equal(compact.rows.length, performance.rows.length);
  assert.equal(compact.rows.find((row) => row.source === ads.id).campaigns, 36);
  const campaignsPath = "/api/performance?vista=campanhas&cliente=" + encodeURIComponent(company);
  const firstPage = await readWorkspace(campaignsPath);
  const lastPage = await readWorkspace(campaignsPath + "&pagina=2");
  assert.deepEqual([firstPage.rows.length, firstPage.next, lastPage.rows.length, lastPage.next], [30, true, 7, false]);
  assert.equal(new Set([...firstPage.rows, ...lastPage.rows].map((row) => row.source + ":" + row.campaign)).size, 37);
  assert.deepEqual((await readWorkspace(campaignsPath, editor)).rows, []);
  const past = await readWorkspace("/api/performance?de=2024-01-01&ate=2024-01-03");
  assert.deepEqual(past.anomalies, []);
  const decisions = Array.from({ length: 212 }, (_, index) => ({
    id: crypto.randomUUID(), version: index + 1, company, data: {
      step: index === 0 ? "Revisar mensuração histórica" : "Decisão do mês " + index,
      status: "Aberta", at: new Date().toISOString(),
    },
  }));
  const decisionRows = JSON.stringify(decisions);
  await db.batch([
    db.prepare(`INSERT INTO carteira_commands(version,id,author,fingerprint)
      SELECT json_extract(value,'$.version'),json_extract(value,'$.id'),'integracao-piloto','fixture'
      FROM json_each(?)`).bind(decisionRows),
    db.prepare(`INSERT INTO carteira_decisions(id,company,version,data)
      SELECT json_extract(value,'$.id'),json_extract(value,'$.company'),json_extract(value,'$.version'),json_extract(value,'$.data')
      FROM json_each(?)`).bind(decisionRows),
  ]);
  const recentDecisions = await readWorkspace("/api/experimentos?vista=decisoes");
  assert.equal(recentDecisions.rows.length, 20);
  assert(recentDecisions.next);
  const pastDecision = "/api/experimentos?vista=decisoes&q=mensuracao+historica";
  assert.deepEqual((await readWorkspace(pastDecision)).rows.map(({ id }) => id), [decisions[0].id]);
  assert.deepEqual((await readWorkspace(pastDecision, editor)).rows, []);
  await verify(await post({ experiment: "teste-feirao", decision: decisions[0].id, linked: true }, "/api/experimentos"));
  assert((await readWorkspace("/api/experimentos")).links.some((item) => item.id === decisions[0].id));
  const ga = performance.sources.find((item) => item.provider === "ga4");
  const latestGa4 = performance.rows.find((row) => row.source === ga.id).last;
  await db.batch(Array.from({ length: 5 }, (_, index) => {
    const pastDay = new Date(Date.parse(latestGa4) - (index + 1) * 7 * 86400000).toISOString().slice(0, 10);
    return db.prepare("INSERT INTO performance_daily(source,day,campaign,data) VALUES(?,?,'',?)")
      .bind(ga.id, pastDay, JSON.stringify({ values: { sessions: 3, keyEvents: 1 } }));
  }));
  const outlier = (await readWorkspace("/api/performance")).anomalies.find((item) => item.source === ga.id && item.metric === "sessions");
  assert.deepEqual([outlier.day, outlier.value, outlier.expected, outlier.samples], [latestGa4, 31, 3, 5]);
  assert(!(await readWorkspace("/api/performance?de=" + day)).anomalies.some((item) => item.source === ga.id));
  await verify(await post({ action: "sync", source: ga.id }, "/api/performance"));
  const beforeDisconnect = (await readWorkspace("/api/performance")).rows.find(row => row.source === ga.id);
  await verify(await post({ action: "disconnect", source: ga.id }, "/api/performance"));
  assert.deepEqual((await readWorkspace("/api/performance")).rows.find(row => row.source === ga.id), beforeDisconnect);
  await verify(await scheduled());
  const existingReview = (await readWorkspace("/api/performance")).reviews.find((item) => item.company === company);
  assert(existingReview);
  const stale = new Date(Date.now() - 2 * 60 * 60_000).toISOString();
  const lagging = { ...existingReview, generated: stale, pending: [{ provider: "google_ads", resource: ads.resource }] };
  await db.prepare("UPDATE performance_reviews SET generated=?,data=? WHERE company=? AND week=?")
    .bind(stale, JSON.stringify(lagging), company, existingReview.week).run();
  await db.prepare("UPDATE performance_sources SET throughDay='' WHERE id=?").bind(ads.id).run();
  await verify(await scheduled());
  let review = (await readWorkspace("/api/performance")).reviews.find((item) => item.company === company);
  assert(review.pending.some((item) => item.resource === ads.resource));
  const throughWeek = new Date(Date.parse(review.week) + 6 * 86400000).toISOString().slice(0, 10);
  await db.batch([db.prepare("UPDATE performance_sources SET throughDay=? WHERE id=?").bind(throughWeek, ads.id),
    db.prepare("UPDATE performance_reviews SET generated=? WHERE company=? AND week=?").bind(stale, company, review.week)]);
  await verify(await scheduled());
  review = (await readWorkspace("/api/performance")).reviews.find((item) => item.company === company);
  assert(!review.pending.some((item) => item.resource === ads.resource));
  const calls=mediaCalls;
  const googleSetup = await readWorkspace("/api/performance?vista=fontes");
  assert.equal(googleSetup.google.configured, false);
  assert.equal(googleSetup.google.vault, true);
  assert(googleSetup.accounts.some(row => row.id === secondCompany));
  assert.equal((await readWorkspace("/api/performance?vista=fontes", editor)).google, undefined);
  const oauthPath = "/api/performance/google";
  const activate = (body, cookie, identity = actor) => mf.dispatchFetch(origin + oauthPath, { method: "POST",
    headers: { ...identity, Origin: origin, Cookie: cookie, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  for (const [provider, code, resource, client] of [
    ["google_ads", "ads", "9876543210", secondCompany], ["ga4", "ga4", "54321", secondCompany],
    ["search_console", "search", "sc-domain:pilot.test", company],
  ]) {
    const start = { action: "start", provider, company: client };
    await verify(await activate(start, "", editor), 403);
    const authorization = new URL((await verify(await post(start, oauthPath))).authorizationUrl);
    assert.equal(authorization.origin, "https://accounts.google.com");
    assert.equal(authorization.searchParams.get("code_challenge_method"), "S256");
    assert.equal(authorization.searchParams.get("redirect_uri"), origin + oauthPath + "/callback");
    const callback = origin + oauthPath + "/callback?" + new URLSearchParams({ code, state: authorization.searchParams.get("state") });
    const completed = await mf.dispatchFetch(callback, { headers: actor, redirect: "manual" });
    assert.equal(completed.status, 303);
    assert.equal(completed.headers.get("Location"), "/integracoes?grupo=google&google=autorizado#fontes-google");
    const cookie = completed.headers.get("Set-Cookie");
    assert.match(cookie, /HttpOnly; Secure; SameSite=Lax/);
    const discovery = await verify(await mf.dispatchFetch(origin + oauthPath, { headers: { ...actor, Cookie: cookie.split(";")[0] } }));
    assert.equal(discovery.company, client);
    assert.deepEqual(discovery.resources.map(row => row.resource), [resource]);
    assert(!JSON.stringify(discovery).includes("oauth-verified-token"));
    await verify(await activate({ action: "activate", resource: "1111111111" }, cookie.split(";")[0]), 422);
    await verify(await activate({ action: "activate", resource }, cookie.split(";")[0]), 202);
    await verify(await activate({ action: "activate", resource }, cookie.split(";")[0]), 409);
    const replay = await mf.dispatchFetch(callback, { headers: actor, redirect: "manual" });
    assert.match(replay.headers.get("Location"), /google=falhou/);
    const linked = await db.prepare("SELECT id, credential FROM performance_sources WHERE provider=? AND resource=?").bind(provider, resource).first();
    assert(!linked.credential.includes("oauth-verified-token"));
    const windows = () => db.prepare("SELECT count(*) amount FROM performance_imports WHERE source=?").bind(linked.id).first();
    assert.equal((await windows()).amount, 13);
    await verify(await scheduled());
    assert.equal((await windows()).amount, 12);
  }
  const comparison = await readWorkspace("/api/performance?vista=comparacao");
  assert(comparison.through < day);
  const series = await readWorkspace("/api/performance?vista=serie&fonte=" + ads.id + "&indicador=spend");
  assert.equal(series.points.length, 30);
  assert(series.points.some(p => p.value === null));
  assert(series.points.some(p => p.value > 0));
  await verify(await mf.dispatchFetch(origin + "/api/performance?vista=serie&fonte=" + ads.id + "&indicador=spend", { headers: editor }), 404);
  const consultation = { question: "Quanto investimos?", from: comparison.through, through: day };
  const consult = await verify(await post(consultation, "/api/performance/consulta"));
  assert.equal(consult.kind, "total");
  assert(consult.rows.some(r => r.currency === "USD" && r.company === secondCompany));
  assert(consult.rows.some(r => r.currency === "BRL" && r.company === company));
  const filtered = await verify(await post({ ...consultation, company }, "/api/performance/consulta"));
  assert(filtered.rows.every(row => row.company === company));
  const unsupported = await verify(await post({ ...consultation, question: "Qual a previsão de investimento?" }, "/api/performance/consulta"));
  assert.equal(unsupported.kind, "unsupported");
  const settingsPath = "/api/integracoes/google/configuracao";
  const privateSettings = async (method, headers, body) => mf.dispatchFetch(origin + settingsPath, {
    method, headers: { ...headers, Origin: origin, "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}),
  });
  await verify(await privateSettings("GET", editor), 403);
  await verify(await privateSettings("GET", {}), 401);
  const setupData = { email: officialEmail, clientId: oauthClient, clientSecret: "initial-secret-fixture", revision: 0 };
  await verify(await privateSettings("POST", editor, setupData), 403);
  assert.equal((await mf.dispatchFetch(origin + settingsPath, {
    method: "POST", headers: { ...actor, Origin: "https://other.example", "Content-Type": "application/json" }, body: JSON.stringify(setupData),
  })).status, 403);
  const savedSettings = await verify(await post(setupData, settingsPath));
  assert.equal(savedSettings.settings.email, officialEmail);
  assert.equal(savedSettings.settings.revision, 1);
  assert(!JSON.stringify(savedSettings).includes(setupData.clientSecret));
  assert(!JSON.stringify(await readWorkspace(settingsPath)).includes(oauthClient));
  const ciphertext = await db.prepare("SELECT credential,updatedBy FROM performance_google_settings WHERE id=1").first();
  assert.equal(ciphertext.updatedBy, actor["oai-authenticated-user-id"]);
  assert(!ciphertext.credential.includes(setupData.clientSecret) && !ciphertext.credential.includes(oauthClient));

  async function consent(provider, code, expected = "servico_autorizado") {
    const authorization = new URL((await verify(await post({ action: "authorize", provider, company }, oauthPath))).authorizationUrl);
    assert.equal(authorization.searchParams.get("login_hint"), officialEmail);
    assert.match(authorization.searchParams.get("scope"), /openid email/);
    const callback = origin + oauthPath + "/callback?" + new URLSearchParams({ code, state: authorization.searchParams.get("state") });
    const completed = await mf.dispatchFetch(callback, { headers: actor, redirect: "manual" });
    assert.equal(completed.status, 303);
    assert(new URL(completed.headers.get("Location"), origin).searchParams.get("google") === expected);
    assert.equal(completed.headers.get("Set-Cookie"), null);
    const replay = await mf.dispatchFetch(callback, { headers: actor, redirect: "manual" });
    assert.match(replay.headers.get("Location"), /google=falhou/);
  }
  const discover = (provider, headers = actor) => mf.dispatchFetch(origin + oauthPath + "?provider=" + provider, { headers });
  const linkShared = (provider, company, resource, manager) => post({ action: "link", provider, company, resource, manager }, oauthPath);
  wrongEmail = true;
  await consent("ga4", "ga4", "email_diferente");
  wrongEmail = false;
  await verify(await discover("ga4"), 409);
  await verify(await discover("ga4", editor), 403);
  await consent("ga4", "ga4");
  assert.deepEqual((await verify(await discover("ga4"))).resources.map(r => r.resource), ["64321", "75321"]);
  const firstGrant = consentCount;
  await verify(await linkShared("ga4", company, "64321"), 202);
  await verify(await linkShared("ga4", secondCompany, "75321"), 202);
  await verify(await linkShared("ga4", secondCompany, "64321"), 409);
  assert.equal(firstGrant, consentCount);
  await consent("google_ads", "ads");
  const clientAd = (await verify(await discover("google_ads"))).resources[0];
  assert.equal(clientAd.manager, "9999999999");
  await verify(await linkShared("google_ads", company, clientAd.resource, clientAd.manager), 202);
  await consent("search_console", "search");
  await verify(await linkShared("search_console", secondCompany, "sc-domain:patrimonio.test"), 202);
  const sharedRows = await db.prepare("SELECT id,company,provider,resource,credential FROM performance_sources WHERE googleShared=1").all();
  assert.equal(sharedRows.results.length, 4);
  assert(sharedRows.results.every(row => row.credential === null));
  const sharedSecret = await db.prepare("SELECT credential FROM performance_google_authorizations WHERE provider='ga4'").first();
  assert(!sharedSecret.credential.includes("agency-refresh-ga4"));
  await verify(await scheduled());
  const sharedPerformance = await readWorkspace("/api/performance");
  assert(sharedPerformance.rows.filter(row => sharedRows.results.some(s => s.id === row.source)).length === 4);
  const sharedGa4 = sharedRows.results.find(row => row.resource === "64321");
  const otherGa4 = sharedRows.results.find(row => row.resource === "75321");
  const performancePath = "/api/performance";
  const queueCount = async source => (await db.prepare("SELECT count(*) n FROM performance_imports WHERE source=?").bind(source).first()).n;
  assert.equal(await queueCount(sharedGa4.id), 12);
  const rotated = await verify(await post({ email: officialEmail, clientSecret: "rotated-fixture-secret", revision: 1 }, settingsPath));
  assert.equal(rotated.settings.services.ga4, "authorized");
  await verify(await discover("ga4"));
  assert.equal(lastSecret, "rotated-fixture-secret");
  await verify(await post({ ...setupData, revision: 1 }, settingsPath), 409);
  expireGa4 = true;
  const expiredReply = await verify(await discover("ga4"), 409);
  assert(!JSON.stringify(expiredReply).includes("sensitive-identity"));
  assert.equal((await readWorkspace(settingsPath)).services.ga4, "expired");
  expireGa4 = false;
  await consent("ga4", "ga4");
  assert.equal((await readWorkspace(settingsPath)).services.ga4, "authorized");
  revokedProperty = "properties/64321";
  await db.prepare("DELETE FROM performance_imports WHERE source=?").bind(sharedGa4.id).run();
  await verify(await post({ action: "sync", source: sharedGa4.id }, performancePath), 422);
  let connection = (await readWorkspace(performancePath)).sources;
  assert(connection.find(row => row.id === sharedGa4.id).error.includes("ainda tem acesso"));
  assert.equal(connection.find(row => row.id === otherGa4.id).error, "");
  assert.equal((await readWorkspace(settingsPath)).services.ga4, "authorized");
  assert(!(await verify(await discover("ga4"))).resources.some(r => r.resource === "64321"));
  revokedProperty = "";
  const before = sharedPerformance.rows.find(row => row.source === sharedGa4.id);
  await verify(await post({ action: "disconnect", source: sharedGa4.id }, performancePath));
  assert.deepEqual((await readWorkspace(performancePath)).rows.find(row => row.source === sharedGa4.id), before);
  assert.equal((await readWorkspace(settingsPath)).services.ga4, "authorized");
  const replacement = { email: "nova@eba.example", revision: 2 };
  const preview = await verify(await post(replacement, settingsPath));
  assert(preview.confirmationRequired && preview.services.length === 3);
  assert.equal((await readWorkspace(settingsPath)).email, officialEmail);
  await verify(await post({ ...replacement, confirm: true }, settingsPath));
  assert.equal((await readWorkspace(settingsPath)).services.ga4, "pending");
  connection = (await readWorkspace(performancePath)).sources;
  assert.equal(connection.find(row => row.id === otherGa4.id).googleShared, 1);
  assert.equal(connection.find(row => row.id === otherGa4.id).connected, 0);
  assert.equal((await db.prepare("SELECT count(*) n FROM integration_audit WHERE provider='google_oauth'").first()).n, 3);
  assert(feedCalls.includes("clarity.microsoft.com"));
  const latestSlot = new Date().toISOString().slice(0, 13);
  const previousRun = await db.prepare("SELECT slot FROM radar_news_runs WHERE slot=?").bind(latestSlot).first();
  if (!previousRun) await verify(await scheduled());
  await db.prepare("UPDATE radar_news_runs SET started=? WHERE slot=?").bind(new Date(Date.now() - 16 * 60_000).toISOString(), latestSlot).run();
  const feedCount = feedCalls.length;
  clarityAvailable = true;
  await verify(await scheduled());
  const resumed = await readWorkspace("/api/sources");
  assert.equal(resumed.history[0].trigger, "scheduled");
  assert.deepEqual(resumed.history[0].attempted, ["Microsoft Clarity"]);
  assert(resumed.history[0].sources.every(source => source.ok));
  assert.deepEqual(feedCalls.slice(feedCount), ["clarity.microsoft.com"]);
  await verify(await scheduled());assert.equal(mediaCalls,calls);
  mode="partial";await verify(await post({action:"sync",provider:"instagram"}));assert.equal((await state()).posts.length,2);
  mode="healthy";await db.prepare("UPDATE integration_connections SET successDay='',retryAt='' WHERE provider='instagram'").run();await verify(await scheduled());
  assert.equal((await state()).posts.length,2);
  mode="limit";assert.equal((await verify(await post({action:"sync",provider:"instagram"}))).status,"limited");
  assert.equal((await verify(await post({action:"sync",provider:"instagram"}))).status,"limited");
  await db.prepare("UPDATE integration_connections SET retryAt='',successDay='' WHERE provider='instagram'").run();
  mode="hold";
  const waiting=new Promise(resolve=>{held=resolve});
  const first=post({action:"sync",provider:"instagram"});
  await waiting;await verify(await scheduled());assert((await state()).connected.find(c=>c.provider==="instagram").busy);
  assert.equal((await verify(await post({action:"sync",provider:"instagram"}))).status,"busy");
  release();await verify(await first);mode="healthy";
  assert.equal((await state()).posts.length,2);
  mode="expired";const expired=await verify(await post({action:"verify",provider:"instagram"}));assert.equal(expired.status,"expired");
  assert.match(expired.message,/expirada/);assert.equal((await state()).posts.length,2);
  mode="healthy";await verify(await post({action:"verify",provider:"instagram"}));
  const hub=async change=>{
   const raw=await mf.dispatchFetch(origin+"/api/conteudo",{headers:actor});
   const {version}=await raw.json(),id=crypto.randomUUID();
   await verify(await post({brand:"eba",id,version,change},"/api/conteudo"));return id;
  };
  const piece=await hub({kind:"edition",edition:{id:"",title:"Peça de teste",brief:"Convidar a agendar.",channel:"Instagram",format:"Post",goal:"Agendamento",stage:"Converter",owner:actor["oai-authenticated-user-id"],due:day,decision:"",radar:"",assets:[],reuse:"",plan:"Acompanhar pelo código de referência."}});
  const pieceSearch = await readWorkspace("/api/busca?q=peca+de+teste");
  assert(pieceSearch.results.some((item) => item.kind === "Conteúdo" && item.id === piece && item.href.includes("id=" + piece)));
  for(const action of ["Produzir","Enviar para revisão","Aprovar"])await hub({kind:"workflow",piece,action,proof:"Aprovação interna",note:""});
  const publication=await hub({kind:"prepare",piece,destination:"WhatsApp",target:"5511999999999",message:"Olá"});
  await hub({kind:"publish",publication,date:day,reference:"https://www.instagram.com/p/teste/"});
  await verify(await post({action:"link",resource:ig,media:"180045001",publication}));
  assert.equal((await state("?publicacao="+publication)).entry.post.likes,12);
  const pub=(await state("?app=whatsapp")).publications[0];
  assert(new URL(pub.link).searchParams.get("text").includes(pub.code));
  await hub({kind:"results",correct:"",rows:[{goal:"Agendamento",externalId:"evento-qa",date:day,source:"Agenda EBA",code:pub.code,value:null}]});
  await verify(await post({action:"disconnect",provider:"meta_ads"}));
  assert.equal((await db.prepare("SELECT credential FROM integration_connections WHERE provider='meta_ads'").first()).credential,null);
  const after = await state("?app=meta_ads");
  assert.equal(after.campaigns.length,1);
  assert.deepEqual(after.audit.map(item=>item.action).sort(),["connect","disconnect"]);
  assert(after.audit.every(item=>item.author==="integracao@example.test"));
  assert(after.connected.find(item=>item.provider==="meta_ads").lastSuccess);
  const reader = await (await mf.dispatchFetch(origin+root+"?app=meta_ads", {headers:editor})).json();
  assert.equal(reader.canManage,false);
  assert.deepEqual(reader.audit,[]);
  assert(reader.jobs.every(job=>job.provider==="meta_ads"));
  await inspect((await mf.ready).origin, actor, publication, { db, request: (path, init) => mf.dispatchFetch(origin + path, init), editor, pauseGoogleCollection, bucket: await mf.getR2Bucket("BUCKET") });
  console.log("Integrações validadas: descoberta, atualização, paginação, erro parcial, retomada, credenciais, vínculo com o Hub e desconexão.");
 }finally{release?.();await mf.dispose()}
}
if(import.meta.url===pathToFileURL(process.argv[1]||"").href)await checkIntegrations();
