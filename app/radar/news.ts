import { normalize } from "../crm/model";
import { readBoundedText, RequestBodyError } from "../../lib/http-body";
import { fingerprint } from "../../lib/fingerprint";
import type { Article, NewsRun, NewsItem, NewsPage, NewsSource, NewsTrigger } from "./news-model";

const feeds = [
  { name: "Google Ads", url: "https://blog.google/products/ads-commerce/rss/" },
  { name: "Microsoft Advertising", url: "https://about.ads.microsoft.com/en/blog/rss" },
  { name: "Microsoft Clarity", url: "https://clarity.microsoft.com/blog/feed/" }
];

const entities: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", apos: "'", quot: '"', nbsp: " ",
  ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“"
};

function decode(value: string) {
  return value.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (original, entity: string) => {
    if (!entity.startsWith("#")) {
      const name = entity.toLowerCase();
      return Object.hasOwn(entities, name) ? entities[name] : original;
    }
    const hexadecimal = entity[1].toLowerCase() === "x";
    const code = parseInt(entity.slice(hexadecimal ? 2 : 1), hexadecimal ? 16 : 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
  });
}

function field(item: string, tag: string) {
  const value = item.match(new RegExp("<" + tag + ">([\\s\\S]*?)</" + tag + ">", "i"))?.[1] ?? "";
  return decode(value.trim().replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/, "$1"));
}

function plain(value: string) {
  return decode(value.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

export function parseArticles(xml: string, feed: { name: string; url: string }, now: number) {
  if (!/<rss[\s>]/i.test(xml) || !/<\/channel>/i.test(xml)) throw Error("Formato de feed inválido");
  const items = new Map<string, Article>();
  const origin = new URL(feed.url).origin;
  const day = 86400000;
  for (const snippet of xml.match(/<item(?:\s[^>]*)?>[\s\S]*?<\/item>/gi) ?? []) {
    const link = field(snippet, "link");
    if (!URL.canParse(link)) continue;
    const address = new URL(link);
    if (address.origin !== origin || address.username || address.password) continue;
    const timestamp = Date.parse(field(snippet, "pubDate"));
    if (!Number.isFinite(timestamp) || timestamp > now + day || timestamp < now - 120 * day) continue;
    const title = plain(field(snippet, "title")).slice(0, 240);
    if (!title) continue;
    const description = field(snippet, "description").replace(/<p>\s*The post <a[\s\S]*$/i, "");
    const summary = plain(description);
    address.hash = "";
    for (const key of [...address.searchParams.keys()]) if (/^(utm_|fbclid$|gclid$)/i.test(key)) address.searchParams.delete(key);
    address.searchParams.sort();
    items.set(address.href, {
      title, summary: summary.length > 200 ? summary.slice(0, 197).replace(/\s+\S*$/, "") + "…" : summary,
      source: feed.name, url: address.href, sourceDate: new Date(timestamp).toISOString().slice(0, 10)
    });
  }
  return [...items.values()].sort((a, b) => b.sourceDate.localeCompare(a.sourceDate)).slice(0, 20);
}

async function readFeed(feed: { name: string; url: string }, now: number) {
  const response = await fetch(feed.url, {
    redirect: "manual", headers: { Accept: "application/rss+xml, application/xml, text/xml" },
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok || !response.body) throw Error("Fonte indisponível");
  try {
    return parseArticles(await readBoundedText(response, 1_500_000), feed, now);
  } catch (error) {
    if (error instanceof RequestBodyError) throw Error("Feed excedeu o limite de tamanho");
    throw error;
  }
}

const stop = new Set(["about", "with", "from", "your", "como", "para", "this", "mais", "sobre", "their", "novo", "nova", "update"]);
function tokens(title: string) {
  return new Set(normalize(title).match(/[a-z0-9]{3,}/g)?.filter((term) => !stop.has(term)) || []);
}

function matches(a: Set<string>, b: Set<string>) {
  if (a.size === b.size && a.size >= 3 && [...a].every((word) => b.has(word))) return true;
  const shared = [...a].filter((word) => b.has(word)).length;
  return shared >= 4 && shared / (a.size + b.size - shared) >= .68;
}

function relevance(article: Article) {
  const title = normalize(article.title);
  const changes = /launch|roll.?out|updat|deprecat|sunset|limit|migration|release|policy|mudanca|lanca|atualiza|descontinua|disponiv|requisito/;
  const operations = /advertis|campaign|conversion|analytics|report|search|ads|tracking|bid|attribution|api|measurement|campanha|convers|relatorio|privacidade|mensur/;
  if (changes.test(title) && operations.test(title + " " + normalize(article.summary))) return { relevance: 2, reason: "Mudança de produto, política ou mensuração" };
  if (changes.test(title) || operations.test(title)) return { relevance: 1, reason: "Acompanhar a fonte" };
  return { relevance: 0, reason: "Leitura complementar" };
}

type RunRow = { slot: string; started: string; finished: string; trigger: NewsTrigger; data: string };

function runData(row: Pick<RunRow, "data">): Pick<NewsRun, "sources" | "attempted"> {
  const data = JSON.parse(row.data) as NewsSource[] | Pick<NewsRun, "sources" | "attempted">;
  return Array.isArray(data) ? { sources: data, attempted: data.map(({ name }) => name) } : data;
}

export async function collectNews(db: D1Database, now = new Date(), trigger: Exclude<NewsTrigger, "unknown"> = "manual") {
  const started = now.toISOString();
  const hour = started.slice(0, 13);
  const abandoned = new Date(now.getTime() - 120_000).toISOString();
  const runs = await db.prepare("SELECT slot,started,finished,trigger,data FROM radar_news_runs WHERE slot>=? AND slot<? ORDER BY slot DESC LIMIT 2")
    .bind(hour, hour + ";").all<RunRow>();
  const [latest, prior] = runs.results;
  let slot = hour;
  let previous: NewsSource[] = [];
  if (latest?.finished) {
    previous = runData(latest).sources;
    if (trigger === "manual" || previous.every(({ ok }) => ok) || latest.slot !== hour ||
      now.getTime() - Date.parse(latest.started) < 15 * 60_000) return { status: "current" } as const;
    slot = hour + ":retry";
  } else if (latest) {
    slot = latest.slot;
    if (prior?.finished) previous = runData(prior).sources;
  }
  const claimed = await db.prepare(`INSERT INTO radar_news_runs(slot,started,finished,data,trigger) VALUES(?,?,'','[]',?)
    ON CONFLICT(slot) DO UPDATE SET started=excluded.started,trigger=excluded.trigger WHERE finished='' AND started<?`)
    .bind(slot, started, trigger, abandoned).run();
  if (!claimed.meta.changes) {
    const active = await db.prepare("SELECT finished FROM radar_news_runs WHERE slot=?").bind(slot).first<{ finished: string }>();
    return { status: active?.finished ? "current" : "running" } as const;
  }
  const selected = feeds.filter((feed) => !previous.some((source) => source.name === feed.name && source.ok));
  const outcomes = await Promise.allSettled(selected.map((feed) => readFeed(feed, now.getTime())));
  const checked = outcomes.map((outcome, index): NewsSource => {
    const name = selected[index].name;
    if (outcome.status === "fulfilled") return { name, ok: true, amount: outcome.value.length, checkedAt: started };
    const message = outcome.reason instanceof Error ? outcome.reason.message : "";
    const error = ["Formato de feed inválido", "Feed excedeu o limite de tamanho"].includes(message) ? message : "Fonte indisponível";
    console.warn("Falha no feed do Radar", name, error);
    return { name, ok: false, amount: 0, checkedAt: started, error };
  });
  const sources = feeds.flatMap(({ name }) => checked.find((source) => source.name === name) || previous.find((source) => source.name === name) || []);
  const changes = outcomes.flatMap((outcome) => outcome.status === "fulfilled" ? outcome.value : []);
  const recent = await db.prepare(`SELECT id,groupId,title,url,sourceDate FROM radar_news
    WHERE sourceDate>=? ORDER BY sourceDate DESC,id LIMIT 1200`)
    .bind(new Date(now.getTime() - 35 * 86_400_000).toISOString().slice(0, 10))
    .all<Pick<NewsItem, "id" | "groupId" | "title" | "url" | "sourceDate">>();
  const candidates = recent.results.map((item) => ({ ...item, tokens: tokens(item.title) }));
  const commands: D1PreparedStatement[] = [];
  for (const article of changes) {
    const id = await fingerprint(article.url);
    const words = tokens(article.title);
    const existing = candidates.find((item) => item.id === id) || candidates.find((item) =>
      Math.abs(Date.parse(item.sourceDate) - Date.parse(article.sourceDate)) <= 14 * 86_400_000 && matches(words, item.tokens));
    const group = existing?.groupId || id;
    const score = relevance(article);
    candidates.push({ id, groupId: group, title: article.title, url: article.url, sourceDate: article.sourceDate, tokens: words });
    commands.push(db.prepare(`INSERT INTO radar_news(id,collector,groupId,url,title,summary,source,sourceDate,firstSeen,lastSeen,relevance,reason)
      SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM radar_news_runs WHERE slot=? AND started=? AND finished='')
      ON CONFLICT(id) DO UPDATE SET title=excluded.title,summary=excluded.summary,
      sourceDate=excluded.sourceDate,lastSeen=excluded.lastSeen,relevance=excluded.relevance,reason=excluded.reason
      WHERE excluded.lastSeen>=radar_news.lastSeen`)
      .bind(id, slot, group, article.url, article.title, article.summary, article.source, article.sourceDate, started, started, score.relevance, score.reason, slot, started));
  }
  commands.push(db.prepare("UPDATE radar_news_runs SET finished=?,data=? WHERE slot=? AND started=? AND finished=''")
    .bind(new Date().toISOString(), JSON.stringify({ sources, attempted: selected.map(({ name }) => name) }), slot, started));
  await db.batch(commands);
  return { status: "collected", healthy: sources.filter((source) => source.ok).length, total: sources.length } as const;
}

export async function readNews(db: D1Database, page: number, relevant: boolean): Promise<NewsPage> {
  const [items, runs] = await db.batch<Record<string, unknown>>([
    db.prepare(`WITH groups AS (SELECT groupId,max(sourceDate) published,max(relevance) score FROM radar_news GROUP BY groupId
      HAVING score>=? ORDER BY published DESC,groupId LIMIT 13 OFFSET ?)
      SELECT r.* FROM groups g JOIN radar_news r ON r.groupId=g.groupId ORDER BY g.published DESC,g.groupId,r.relevance DESC,r.sourceDate DESC,r.id`)
      .bind(Number(relevant) * 2, (page - 1) * 12),
    db.prepare("SELECT slot,started,finished,data,trigger FROM radar_news_runs WHERE finished<>'' ORDER BY started DESC LIMIT 12"),
  ]);
  const groups = new Map<string, NewsItem[]>();
  for (const item of items.results as unknown as NewsItem[]) {
    const group = groups.get(item.groupId) || [];
    group.push(item); groups.set(item.groupId, group);
  }
  const history = (runs.results as unknown as RunRow[]).map(({ started, finished, trigger, ...row }) => ({ started, finished, trigger, ...runData(row) }));
  return { groups: [...groups].slice(0, 12).map(([id, items]) => ({ id, items })), history, fetchedAt: history[0]?.finished || "", next: groups.size > 12 };
}
