import { daily } from "../app/integracoes/sync-engine";
import { scheduledGoogle } from "../app/performance/collection";
import { prepareReviews } from "../app/performance/report";
import { collectNews } from "../app/radar/news";

export async function runWorkspaceSchedule(db: D1Database, integrations: boolean, respectSchedule = true) {
  const sync = integrations ? [daily(db, respectSchedule), scheduledGoogle(db)] : [];
  const integrationResults = Promise.allSettled(sync);
  const tasks = await Promise.allSettled([collectNews(db, new Date(), "scheduled").then((result) => {
    if (result.status === "collected") console.info("Radar automático", result);
  }), integrationResults.then(() => prepareReviews(db))]);
  const statuses = [...await integrationResults, ...tasks];
  if (statuses.some((result) => result.status === "rejected")) throw Error("Parte da rotina do workspace falhou.");
}
