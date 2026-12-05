import { DurableObject } from "cloudflare:workers";
import { processOne, type Env } from "./queue";
export class MediaProcessor extends DurableObject<Env> {
  async fetch(req: Request) {
    const container = this.ctx.container;
    if (!container)
      return new Response("Processador indisponível", { status: 503 });
    if (!container.running) container.start({ enableInternet: true });
    await container.setInactivityTimeout(60000);
    const port = container.getTcpPort(8080);
    for (let i = 0; i < 40; i++) {
      try {
        if ((await port.fetch("http://media/health")).ok)
          return port.fetch(req);
      } catch {}
      await new Promise((r) => setTimeout(r, 500));
    }
    return new Response("Processador indisponível", { status: 503 });
  }
}
const consumer = {
  async scheduled(_event: ScheduledController, env: Env) {
    for (let i = 0; i < 5; i++) if (!(await processOne(env))) break;
  },
};
export default consumer;
